import {
  DEFAULT_MAX_DOTS,
  DOT_RENDER_THRESHOLD_PX,
  computeSafeSpacingPx,
  getMaxDistanceToBounds,
  interpolateDotDiameter,
  isPointInsideShape,
} from './halftoneMath';
import { parseUiToMainMessage } from '../shared/validation';
import type {
  CenterMode,
  GenerateHalftonePayload,
  GenerateSuccessPayload,
  MainToUiMessage,
  SelectionInfoPayload,
  SupportedShapeType,
  UiColor,
} from '../shared/types';

declare const __html__: string;

const UI_WIDTH = 360;
const UI_HEIGHT = 620;
const CHUNK_SIZE = 200;
const GENERATED_TAG_KEY = 'halftoneGenerated';
const GENERATED_TAG_VALUE = '1';
const GENERATED_SOURCE_KEY = 'halftoneSourceId';

class UserFacingError extends Error {}

type SupportedNode = RectangleNode | EllipseNode;
type EditableParentNode = BaseNode & ChildrenMixin;

figma.showUI(__html__, {
  width: UI_WIDTH,
  height: UI_HEIGHT,
  themeColors: true,
});

function isSupportedNode(node: SceneNode): node is SupportedNode {
  return node.type === 'RECTANGLE' || node.type === 'ELLIPSE';
}

function isEditableParentNode(node: BaseNode | null): node is EditableParentNode {
  if (node === null) {
    return false;
  }

  return 'appendChild' in node && 'insertChild' in node && 'children' in node;
}

function postToUi(message: MainToUiMessage): void {
  figma.ui.postMessage(message);
}

function getSelectionInfo(): SelectionInfoPayload {
  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    return {
      supported: false,
      reason: 'NONE_SELECTED',
    };
  }

  if (selection.length > 1) {
    return {
      supported: false,
      reason: 'MULTIPLE_SELECTED',
    };
  }

  const selectedNode = selection[0];
  if (!isSupportedNode(selectedNode)) {
    return {
      supported: false,
      reason: 'UNSUPPORTED_TYPE',
      nodeName: selectedNode.name,
    };
  }

  if (selectedNode.width <= 0 || selectedNode.height <= 0) {
    return {
      supported: false,
      reason: 'ZERO_SIZE',
      nodeName: selectedNode.name,
      shapeType: selectedNode.type,
      bounds: {
        width: selectedNode.width,
        height: selectedNode.height,
      },
    };
  }

  return {
    supported: true,
    nodeName: selectedNode.name,
    shapeType: selectedNode.type,
    bounds: {
      width: selectedNode.width,
      height: selectedNode.height,
    },
  };
}

function postSelectionInfo(): void {
  postToUi({
    type: 'SELECTION_INFO',
    payload: getSelectionInfo(),
  });
}

function getSelectedSupportedNode(): SupportedNode {
  const selection = figma.currentPage.selection;

  if (selection.length === 0) {
    throw new UserFacingError('Select one rectangle or ellipse before generating halftone.');
  }

  if (selection.length > 1) {
    throw new UserFacingError('Select exactly one rectangle or ellipse.');
  }

  const selectedNode = selection[0];
  if (!isSupportedNode(selectedNode)) {
    throw new UserFacingError('Selection must be a rectangle or ellipse.');
  }

  if (selectedNode.width <= 0 || selectedNode.height <= 0) {
    throw new UserFacingError('Selection has invalid dimensions.');
  }

  return selectedNode;
}

function getEditableParent(node: SceneNode): EditableParentNode {
  const parent = node.parent;
  if (!isEditableParentNode(parent)) {
    throw new UserFacingError('Unable to place generated halftone in this location.');
  }

  if (parent.type === 'INSTANCE') {
    throw new UserFacingError('Nodes inside instances are not supported. Detach first or select another node.');
  }

  return parent;
}

function clearSolidPaint(node: GeometryMixin): void {
  node.fills = [];
  node.strokes = [];
}

function applyCornerRadii(source: RectangleNode, frame: FrameNode): void {
  if (typeof source.cornerRadius === 'number') {
    frame.cornerRadius = source.cornerRadius;
  }

  frame.topLeftRadius = source.topLeftRadius;
  frame.topRightRadius = source.topRightRadius;
  frame.bottomLeftRadius = source.bottomLeftRadius;
  frame.bottomRightRadius = source.bottomRightRadius;
}

function appendEllipseMask(frame: FrameNode, width: number, height: number): void {
  const mask = figma.createEllipse();
  mask.resize(width, height);
  mask.x = 0;
  mask.y = 0;
  mask.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
  mask.strokes = [];
  mask.isMask = true;
  frame.appendChild(mask);
}

function toDotPaint(color: UiColor): SolidPaint {
  return {
    type: 'SOLID',
    color: {
      r: color.r,
      g: color.g,
      b: color.b,
    },
    opacity: color.a,
  };
}

function resolveCenter(
  centerMode: CenterMode,
  customCenter: GenerateHalftonePayload['customCenter'],
  width: number,
  height: number,
): { x: number; y: number } {
  if (centerMode === 'CUSTOM' && customCenter) {
    return {
      x: customCenter.xNorm * width,
      y: customCenter.yNorm * height,
    };
  }

  return {
    x: width / 2,
    y: height / 2,
  };
}

function removePreviousGeneratedNodes(parent: EditableParentNode, sourceId: string): void {
  for (const child of [...parent.children]) {
    if (
      child.getPluginData(GENERATED_TAG_KEY) === GENERATED_TAG_VALUE &&
      child.getPluginData(GENERATED_SOURCE_KEY) === sourceId
    ) {
      child.remove();
    }
  }
}

function createOutputFrame(source: SupportedNode, parent: EditableParentNode): FrameNode {
  const frame = figma.createFrame();
  frame.name = `Halftone: ${source.name}`;
  frame.x = source.x;
  frame.y = source.y;
  frame.rotation = source.rotation;
  frame.resize(source.width, source.height);
  clearSolidPaint(frame);

  if (source.type === 'RECTANGLE') {
    frame.clipsContent = true;
    applyCornerRadii(source, frame);
  } else {
    frame.clipsContent = false;
    appendEllipseMask(frame, source.width, source.height);
  }

  frame.setPluginData(GENERATED_TAG_KEY, GENERATED_TAG_VALUE);
  frame.setPluginData(GENERATED_SOURCE_KEY, source.id);

  const insertAt = Math.max(parent.children.indexOf(source) + 1, 0);
  parent.insertChild(insertAt, frame);
  return frame;
}

function toUserMessage(error: unknown): string {
  if (error instanceof UserFacingError) {
    return error.message;
  }

  return 'Failed to generate halftone pattern.';
}

function yieldToFigma(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

async function generateHalftone(payload: GenerateHalftonePayload): Promise<GenerateSuccessPayload> {
  const source = getSelectedSupportedNode();
  const parent = getEditableParent(source);

  if (payload.replacePrevious) {
    removePreviousGeneratedNodes(parent, source.id);
  }

  const shape: SupportedShapeType = source.type;
  const width = source.width;
  const height = source.height;
  const usedSpacingPx = computeSafeSpacingPx({
    width,
    height,
    spacingPx: payload.spacingPx,
    shape,
    maxDots: DEFAULT_MAX_DOTS,
  });
  const spacingAdjusted = Math.abs(usedSpacingPx - payload.spacingPx) > 0.001;

  const outputFrame = createOutputFrame(source, parent);
  const dotPaint = toDotPaint(payload.color);
  const center = resolveCenter(payload.centerMode, payload.customCenter, width, height);
  const maxDistance = getMaxDistanceToBounds(center.x, center.y, width, height);

  const startTime = Date.now();
  let dotCount = 0;
  let chunkCounter = 0;

  outer: for (let y = usedSpacingPx / 2; y < height; y += usedSpacingPx) {
    for (let x = usedSpacingPx / 2; x < width; x += usedSpacingPx) {
      if (!isPointInsideShape(shape, x, y, width, height)) {
        continue;
      }

      const normalizedDistance = maxDistance === 0 ? 0 : Math.min(Math.hypot(x - center.x, y - center.y) / maxDistance, 1);
      const diameter = interpolateDotDiameter(
        payload.minDotPx,
        payload.maxDotPx,
        normalizedDistance,
        payload.direction,
      );

      if (diameter < DOT_RENDER_THRESHOLD_PX) {
        continue;
      }

      const dot = figma.createEllipse();
      dot.resize(diameter, diameter);
      dot.x = x - diameter / 2;
      dot.y = y - diameter / 2;
      dot.fills = [dotPaint];
      dot.strokes = [];

      outputFrame.appendChild(dot);

      dotCount += 1;
      chunkCounter += 1;

      if (dotCount >= DEFAULT_MAX_DOTS) {
        break outer;
      }

      if (chunkCounter >= CHUNK_SIZE) {
        chunkCounter = 0;
        await yieldToFigma();
      }
    }
  }

  if (dotCount === 0) {
    outputFrame.remove();
    throw new UserFacingError('No dots were generated. Reduce spacing or increase dot sizes.');
  }

  figma.currentPage.selection = [outputFrame];
  figma.viewport.scrollAndZoomIntoView([outputFrame]);

  return {
    nodeId: outputFrame.id,
    dotCount,
    elapsedMs: Date.now() - startTime,
    usedSpacingPx,
    spacingAdjusted,
  };
}

let generationInProgress = false;

figma.ui.onmessage = async (raw: unknown): Promise<void> => {
  const message = parseUiToMainMessage(raw);
  if (!message) {
    figma.notify('Invalid message from plugin UI.', { error: true });
    return;
  }

  if (message.type === 'REQUEST_SELECTION_INFO') {
    postSelectionInfo();
    return;
  }

  if (generationInProgress) {
    postToUi({
      type: 'GENERATE_ERROR',
      payload: { message: 'Generation is already running. Wait for it to finish.' },
    });
    return;
  }

  generationInProgress = true;

  try {
    const result = await generateHalftone(message.payload);

    postToUi({
      type: 'GENERATE_SUCCESS',
      payload: result,
    });

    if (result.spacingAdjusted) {
      figma.notify(`Density adjusted: spacing set to ${result.usedSpacingPx.toFixed(2)}px.`, {
        timeout: 3500,
      });
    }
  } catch (error: unknown) {
    const userMessage = toUserMessage(error);
    console.error('[halftone] generation failed', error);

    figma.notify(userMessage, { error: true });
    postToUi({
      type: 'GENERATE_ERROR',
      payload: { message: userMessage },
    });
  } finally {
    generationInProgress = false;
  }
};

figma.on('selectionchange', () => {
  postSelectionInfo();
});

postSelectionInfo();
