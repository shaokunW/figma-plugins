import { parseUiToMainMessage } from '../shared/validation';
import type {
  ApplyReport,
  ApplySpecPayload,
  CanonicalNode,
  ConnectionConfig,
  DegradationEntry,
  FailureEntry,
  MainToUiMessage,
  SkippedEntry,
} from '../shared/types';

declare const __html__: string;

const UI_WIDTH = 420;
const UI_HEIGHT = 680;

const UAC_ID_KEY = 'uac:id';
const UAC_MANAGED_KEY = 'uac:managed';
const YIELD_INTERVAL = 100;

class UserFacingError extends Error {}

interface ManagedIndex {
  allById: Map<string, SceneNode>;
  managedNodes: SceneNode[];
}

interface ApplyContext {
  sourceMap: Record<string, string>;
  seenIds: Set<string>;
  failures: FailureEntry[];
  degradations: DegradationEntry[];
  skipped: SkippedEntry[];
  summary: ApplyReport['summary'];
  touchedCount: number;
}

type SceneParentNode = BaseNode & ChildrenMixin;

type SupportedSceneNode = FrameNode | RectangleNode | TextNode;

const defaultConnection: ConnectionConfig = {
  baseUrl: 'http://localhost:3210',
  token: '',
  mountStrategy: 'CREATE_OR_REUSE_ROOT',
};

const state: {
  isBusy: boolean;
  connection: ConnectionConfig;
} = {
  isBusy: false,
  connection: defaultConnection,
};

figma.showUI(__html__, {
  width: UI_WIDTH,
  height: UI_HEIGHT,
  themeColors: true,
});

function postToUi(message: MainToUiMessage): void {
  figma.ui.postMessage(message);
}

function isReadOnlyMode(): boolean {
  return figma.editorType === 'dev';
}

function postStatus(): void {
  postToUi({
    type: 'STATUS',
    payload: {
      isBusy: state.isBusy,
      mode: isReadOnlyMode() ? 'READ_ONLY' : 'READY',
      connection: state.connection,
    },
  });
}

function isChildOf(node: SceneNode, maybeAncestor: BaseNode): boolean {
  let parent: BaseNode | null = node.parent;
  while (parent) {
    if (parent === maybeAncestor) {
      return true;
    }
    parent = parent.parent;
  }
  return false;
}

function getNodePath(specNodeId: string, fallbackPath: string, sourceMap: Record<string, string>): string {
  return sourceMap[specNodeId] ?? fallbackPath;
}

function setManagedMetadata(node: SceneNode, id: string, managed: boolean): void {
  node.setPluginData(UAC_ID_KEY, id);
  node.setPluginData(UAC_MANAGED_KEY, managed ? 'true' : 'false');
}

function isManagedNode(node: SceneNode): boolean {
  return node.getPluginData(UAC_MANAGED_KEY) === 'true';
}

function getDslId(node: SceneNode): string {
  return node.getPluginData(UAC_ID_KEY);
}

function indexManagedSubtree(mountNode: SceneNode): ManagedIndex {
  const allById = new Map<string, SceneNode>();
  const managedNodes: SceneNode[] = [];

  const walk = (node: SceneNode): void => {
    const nodeDslId = getDslId(node);
    if (nodeDslId && !allById.has(nodeDslId)) {
      allById.set(nodeDslId, node);
    }

    if (nodeDslId && isManagedNode(node)) {
      managedNodes.push(node);
    }

    if ('children' in node) {
      for (const child of node.children) {
        walk(child);
      }
    }
  };

  if ('children' in mountNode) {
    for (const child of mountNode.children) {
      walk(child);
    }
  }

  return { allById, managedNodes };
}

function createNodeByType(type: CanonicalNode['type']): SupportedSceneNode {
  if (type === 'FRAME') {
    return figma.createFrame();
  }

  if (type === 'RECTANGLE') {
    return figma.createRectangle();
  }

  return figma.createText();
}

function parseSolidPaint(color: string, visible?: boolean, opacity?: number): SolidPaint {
  return figma.util.solidPaint(color, {
    visible,
    opacity,
  });
}

function applyFills(
  node: GeometryMixin | TextNode,
  fills: Array<{ color: string; visible?: boolean; opacity?: number }>,
): void {
  const nextFills = fills.map((fill) => parseSolidPaint(fill.color, fill.visible, fill.opacity));
  node.fills = nextFills;
}

function applyStyle(node: SupportedSceneNode, specNode: CanonicalNode, path: string, ctx: ApplyContext): void {
  const style = specNode.style;
  if (!style) {
    return;
  }

  if (style.fills !== undefined) {
    if ('fills' in node) {
      applyFills(node, style.fills);
    } else {
      ctx.degradations.push({ path, reason: 'fills are not supported on this node type' });
      ctx.summary.degraded += 1;
    }
  }

  if (style.strokes !== undefined) {
    if ('strokes' in node) {
      node.strokes = [parseSolidPaint(style.strokes.color)];
      if (style.strokes.weight !== undefined && 'strokeWeight' in node) {
        node.strokeWeight = style.strokes.weight;
      }
      if (style.strokes.align !== undefined && 'strokeAlign' in node) {
        node.strokeAlign = style.strokes.align;
      }
    } else {
      ctx.degradations.push({ path, reason: 'strokes are not supported on this node type' });
      ctx.summary.degraded += 1;
    }
  }

  if (style.cornerRadius !== undefined) {
    if ('cornerRadius' in node) {
      node.cornerRadius = style.cornerRadius;
    } else {
      ctx.degradations.push({ path, reason: 'cornerRadius is not supported on this node type' });
      ctx.summary.degraded += 1;
    }
  }

  if (style.opacity !== undefined && 'opacity' in node) {
    node.opacity = Math.max(0, Math.min(1, style.opacity));
  }

  if (style.effects !== undefined) {
    if ('effects' in node) {
      node.effects = style.effects.map((effect) => ({
        type: effect.type,
        color: figma.util.rgba(effect.color),
        offset: {
          x: effect.offset?.x ?? 0,
          y: effect.offset?.y ?? 0,
        },
        radius: effect.blur ?? 0,
        spread: effect.spread ?? 0,
        visible: effect.visible ?? true,
        blendMode: 'NORMAL',
      }));
    } else {
      ctx.degradations.push({ path, reason: 'effects are not supported on this node type' });
      ctx.summary.degraded += 1;
    }
  }
}

function applyNodeSize(node: LayoutMixin, widthValue?: number, heightValue?: number): void {
  if (widthValue === undefined && heightValue === undefined) {
    return;
  }

  const nextWidth = widthValue ?? node.width;
  const nextHeight = heightValue ?? node.height;
  if (nextWidth > 0 && nextHeight > 0) {
    node.resize(nextWidth, nextHeight);
  }
}

function applySizing(node: SupportedSceneNode, specNode: CanonicalNode, path: string, ctx: ApplyContext): void {
  const sizing = specNode.layout?.sizing;
  if (!sizing) {
    return;
  }

  if (sizing.width !== undefined && 'layoutSizingHorizontal' in node) {
    node.layoutSizingHorizontal = sizing.width.mode;
  }

  if (sizing.height !== undefined && 'layoutSizingVertical' in node) {
    node.layoutSizingVertical = sizing.height.mode;
  }

  let widthValue: number | undefined;
  let heightValue: number | undefined;

  if (sizing.width?.mode === 'FIXED') {
    if (typeof sizing.width.value !== 'number') {
      ctx.failures.push({
        path,
        reason: 'layout.sizing.width.value is required when width mode is FIXED',
        suggestion: 'Provide a numeric value for width.value.',
      });
      ctx.summary.failed += 1;
    } else {
      widthValue = sizing.width.value;
    }
  }

  if (sizing.height?.mode === 'FIXED') {
    if (typeof sizing.height.value !== 'number') {
      ctx.failures.push({
        path,
        reason: 'layout.sizing.height.value is required when height mode is FIXED',
        suggestion: 'Provide a numeric value for height.value.',
      });
      ctx.summary.failed += 1;
    } else {
      heightValue = sizing.height.value;
    }
  }

  if ('resize' in node) {
    applyNodeSize(node, widthValue, heightValue);
  }
}

function applyFrameLayout(frame: FrameNode, specNode: CanonicalNode): void {
  const layout = specNode.layout;
  if (!layout) {
    return;
  }

  const mode = layout.mode ?? 'NONE';
  frame.layoutMode = mode;

  if (mode === 'HORIZONTAL' || mode === 'VERTICAL') {
    if (layout.padding) {
      if (layout.padding.top !== undefined) {
        frame.paddingTop = layout.padding.top;
      }
      if (layout.padding.right !== undefined) {
        frame.paddingRight = layout.padding.right;
      }
      if (layout.padding.bottom !== undefined) {
        frame.paddingBottom = layout.padding.bottom;
      }
      if (layout.padding.left !== undefined) {
        frame.paddingLeft = layout.padding.left;
      }
    }

    if (layout.gap !== undefined) {
      frame.itemSpacing = layout.gap;
    }

    if (layout.primaryAlign !== undefined) {
      frame.primaryAxisAlignItems = layout.primaryAlign;
    }

    if (layout.counterAlign !== undefined) {
      frame.counterAxisAlignItems = layout.counterAlign;
    }

    if (layout.strokesIncludedInLayout !== undefined) {
      frame.strokesIncludedInLayout = layout.strokesIncludedInLayout;
    }
  }
}

function toFontName(textNode: TextNode, specNode: CanonicalNode, path: string): FontName {
  const font = specNode.text?.font;
  if (font) {
    return {
      family: font.family,
      style: font.style,
    };
  }

  if (textNode.fontName === figma.mixed) {
    throw new UserFacingError(`Node ${path} has mixed fonts. Provide text.font in spec.`);
  }

  return textNode.fontName;
}

async function applyText(textNode: TextNode, specNode: CanonicalNode): Promise<void> {
  if (specNode.content === undefined && specNode.text === undefined) {
    return;
  }

  const fontName = toFontName(textNode, specNode, specNode.id);
  await figma.loadFontAsync(fontName);

  if (specNode.text?.font) {
    textNode.fontName = fontName;
  }

  if (specNode.text?.size !== undefined) {
    textNode.fontSize = specNode.text.size;
  }

  if (specNode.text?.lineHeight !== undefined) {
    textNode.lineHeight = {
      unit: 'PIXELS',
      value: specNode.text.lineHeight,
    };
  }

  if (specNode.text?.letterSpacing !== undefined) {
    textNode.letterSpacing = {
      unit: 'PIXELS',
      value: specNode.text.letterSpacing,
    };
  }

  if (specNode.text?.fills) {
    applyFills(textNode, specNode.text.fills);
  }

  if (specNode.content !== undefined) {
    textNode.characters = specNode.content;
  }
}

async function maybeYield(ctx: ApplyContext): Promise<void> {
  ctx.touchedCount += 1;
  if (ctx.touchedCount % YIELD_INTERVAL === 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

function findReusableMount(name: string): FrameNode | null {
  const match = figma.currentPage.findOne((node) => node.type === 'FRAME' && node.name === name);
  return match && match.type === 'FRAME' ? match : null;
}

function resolveMountNode(payload: ApplySpecPayload, mountStrategy: ConnectionConfig['mountStrategy']): FrameNode {
  if (mountStrategy === 'USE_SELECTION') {
    const selection = figma.currentPage.selection;
    if (selection.length !== 1 || selection[0].type !== 'FRAME') {
      throw new UserFacingError('Use Selection mode requires exactly one selected frame.');
    }
    return selection[0];
  }

  const mount = payload.canonicalAst.mount;
  if (mount.reuse) {
    const existing = findReusableMount(mount.name);
    if (existing) {
      return existing;
    }
  }

  const created = figma.createFrame();
  created.name = mount.name;
  created.layoutMode = 'NONE';
  figma.currentPage.appendChild(created);
  return created;
}

function placeNode(parent: SceneParentNode, node: SceneNode, index: number): void {
  if (node.parent !== parent) {
    parent.insertChild(Math.min(index, parent.children.length), node);
    return;
  }

  const currentIndex = parent.children.indexOf(node);
  if (currentIndex !== -1 && currentIndex !== index) {
    parent.insertChild(Math.min(index, parent.children.length - 1), node);
  }
}

async function reconcileNode(
  specNode: CanonicalNode,
  parent: SceneParentNode,
  index: number,
  fallbackPath: string,
  forceUnmanaged: boolean,
  ctx: ApplyContext,
  existingById: Map<string, SceneNode>,
): Promise<SceneNode | null> {
  const path = getNodePath(specNode.id, fallbackPath, ctx.sourceMap);
  let node = existingById.get(specNode.id);
  let created = false;

  if (node && !isChildOf(node, parent) && node.parent !== parent) {
    node = undefined;
  }

  if (node && node.type !== specNode.type) {
    ctx.degradations.push({
      path,
      reason: `Existing node type ${node.type} mismatched spec type ${specNode.type}; recreating node.`,
    });
    ctx.summary.degraded += 1;
    node.remove();
    ctx.summary.deleted += 1;
    node = undefined;
  }

  if (!node) {
    node = createNodeByType(specNode.type);
    created = true;
    parent.insertChild(Math.min(index, parent.children.length), node);
    ctx.summary.created += 1;
  } else {
    placeNode(parent, node, index);
    ctx.summary.updated += 1;
  }

  ctx.seenIds.add(specNode.id);

  const managed = !forceUnmanaged && specNode.managed !== false;
  setManagedMetadata(node, specNode.id, managed);

  if (!managed && !created) {
    ctx.skipped.push({ path, reason: 'managed:false subtree is frozen and was not updated' });
    ctx.summary.skipped += 1;
    return node;
  }

  try {
    node.name = specNode.name ?? specNode.id;
    applyStyle(node as SupportedSceneNode, specNode, path, ctx);

    if (node.type === 'FRAME') {
      applyFrameLayout(node, specNode);
      applySizing(node, specNode, path, ctx);
    } else {
      applySizing(node, specNode, path, ctx);
    }

    if (node.type === 'TEXT') {
      await applyText(node, specNode);
    } else if (specNode.type !== 'TEXT' && (specNode.content !== undefined || specNode.text !== undefined)) {
      ctx.degradations.push({ path, reason: 'Text properties were provided for a non-text node.' });
      ctx.summary.degraded += 1;
    }
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : 'Unknown apply error';
    ctx.failures.push({ path, nodeId: node.id, reason, suggestion: 'Check the spec fields for this node.' });
    ctx.summary.failed += 1;
    return node;
  }

  if (node.type === 'FRAME' && Array.isArray(specNode.children)) {
    for (let i = 0; i < specNode.children.length; i += 1) {
      const child = specNode.children[i];
      await reconcileNode(
        child,
        node,
        i,
        `${path}.children[${i}]`,
        forceUnmanaged || specNode.managed === false,
        ctx,
        existingById,
      );
      await maybeYield(ctx);
    }
  }

  return node;
}

function hasManagedStaleAncestor(node: SceneNode, staleSet: Set<SceneNode>, mountNode: FrameNode): boolean {
  let parent = node.parent;
  while (parent && parent !== mountNode) {
    if (parent.type !== 'PAGE' && 'getPluginData' in parent && staleSet.has(parent as SceneNode)) {
      return true;
    }
    parent = parent.parent;
  }
  return false;
}

function pruneStaleNodes(
  mountNode: FrameNode,
  managedNodes: SceneNode[],
  seenIds: Set<string>,
  summary: ApplyReport['summary'],
): void {
  const staleNodes = managedNodes.filter((node) => {
    const id = getDslId(node);
    return id.length > 0 && !seenIds.has(id);
  });

  const staleSet = new Set(staleNodes);
  for (const node of staleNodes) {
    if (!node.removed && !hasManagedStaleAncestor(node, staleSet, mountNode)) {
      node.remove();
      summary.deleted += 1;
    }
  }
}

async function applySpec(payload: ApplySpecPayload, mountStrategy: ConnectionConfig['mountStrategy']): Promise<ApplyReport> {
  const startedAtDate = new Date();
  const startedAtMs = Date.now();

  const mountNode = resolveMountNode(payload, mountStrategy);
  const managedIndex = indexManagedSubtree(mountNode);

  const ctx: ApplyContext = {
    sourceMap: payload.sourceMap,
    seenIds: new Set<string>(),
    failures: [],
    degradations: [],
    skipped: [],
    summary: {
      created: 0,
      updated: 0,
      skipped: 0,
      failed: 0,
      deleted: 0,
      degraded: 0,
    },
    touchedCount: 0,
  };

  await reconcileNode(
    payload.canonicalAst.root,
    mountNode,
    0,
    '$.root',
    false,
    ctx,
    managedIndex.allById,
  );

  if (payload.canonicalAst.mount.prune === true) {
    pruneStaleNodes(mountNode, managedIndex.managedNodes, ctx.seenIds, ctx.summary);
  }

  const finishedAtDate = new Date();
  return {
    specVersion: payload.specVersion,
    mountNodeId: mountNode.id,
    startedAt: startedAtDate.toISOString(),
    finishedAt: finishedAtDate.toISOString(),
    durationMs: Date.now() - startedAtMs,
    summary: ctx.summary,
    failures: ctx.failures,
    degradations: ctx.degradations,
    skipped: ctx.skipped,
  };
}

function toUserMessage(error: unknown): string {
  if (error instanceof UserFacingError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Unexpected error while applying spec.';
}

figma.ui.onmessage = async (raw: unknown): Promise<void> => {
  const message = parseUiToMainMessage(raw);
  if (!message) {
    figma.notify('Invalid message from plugin UI.', { error: true });
    return;
  }

  if (message.type === 'GET_STATUS') {
    postStatus();
    return;
  }

  if (message.type === 'SET_CONNECTION_CONFIG') {
    state.connection = message.payload;
    postStatus();
    return;
  }

  if (state.isBusy) {
    postToUi({
      type: 'APPLY_ERROR',
      payload: {
        message: 'Apply is already running. Wait for current run to finish.',
      },
    });
    return;
  }

  if (isReadOnlyMode()) {
    const readOnlyMessage = 'Plugin is running in Dev Mode (read-only). Switch to Design Mode to render.';
    figma.notify(readOnlyMessage, { error: true });
    postToUi({
      type: 'APPLY_ERROR',
      payload: { message: readOnlyMessage },
    });
    return;
  }

  state.isBusy = true;
  postStatus();
  postToUi({
    type: 'APPLY_STARTED',
    payload: { specVersion: message.payload.specVersion },
  });

  try {
    const report = await applySpec(message.payload, state.connection.mountStrategy);
    postToUi({
      type: 'APPLY_DONE',
      payload: { report },
    });

    figma.notify(`Apply finished: ${report.summary.created} created, ${report.summary.updated} updated.`, {
      timeout: 2500,
    });
  } catch (error: unknown) {
    const userMessage = toUserMessage(error);
    console.error('[uac-plugin] apply failed', error);
    figma.notify(userMessage, { error: true });
    postToUi({
      type: 'APPLY_ERROR',
      payload: { message: userMessage },
    });
  } finally {
    state.isBusy = false;
    postStatus();
  }
};

postStatus();
