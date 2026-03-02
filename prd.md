本地化自用 PRD：UI-as-Code Render Bridge for Figma（V1）

背景与问题
你现在的约束很清楚：Figma 文件里的节点创建与修改，真正可靠的写入口在 Plugin API；REST API 更偏读取，不适合做“在画布上创建 elements”的渲染器。插件的工作模型也很明确：只能对“用户当前打开的文件”进行读写。
你希望 codex/claude code 在本地生成 UI 描述，然后把它稳定地落到 Figma Desktop 的画布里，并且支持反复迭代，不要每次全量重建。

产品目标（只写能验收的）
V1 只做一件事：把一个 YAML（或其规范化后的 JSON AST）渲染成 Figma 里的一棵“受管理的节点子树”，并且在多次 apply 时尽可能做增量更新（patch），让 code agent 能像改代码一样改 UI。
系统必须在本地跑通闭环：Figma Desktop + 插件 + localhost side server + 本地 code agent；不依赖云端服务，不依赖 Figma REST 写入能力。

非目标（V1 刻意不做的事）
V1 不追求完整 CSS/Flexbox 语义，不追求 100% 特效覆盖，也不追求无人值守的后台渲染（你仍然需要打开目标 Figma 文件并运行插件，这是插件的交互模型）。
V1 不做跨文件批量更新；插件只能编辑当前打开文件。

使用场景（自用真实工作流）
你在本地项目里有一个 spec 文件，比如 ui.yaml。codex/claude code 修改这个文件（或者生成它）。本地 side server 负责解析与校验并对外提供“最新规范”。Figma Desktop 打开某个文件，你运行插件，插件持续拉取/订阅最新规范，把它应用到画布某个 root 节点下，并在每次应用后给出一份 report（成功、失败、降级、跳过的原因与路径）。
关键体验指标不是“第一次生成多炫”，而是“第 20 次微调仍然稳定、可控、可解释”。

运行环境与硬约束（写进 PRD，避免做错形态）
4.1 插件必须运行在 Design 模式（可写）。如果运行在 Dev Mode，插件是只读的，不能编辑文档内容。
4.2 插件网络请求受浏览器 CORS 约束，而且插件 iframe 的 origin 是 null；因此你的 localhost server 必须返回 Access-Control-Allow-Origin: *（以及匹配的 methods/headers），否则 fetch 会被拦截。
4.3 插件 manifest 必须声明 networkAccess，并在 allowedDomains/devAllowedDomains 里允许访问 http://127.0.0.1:<port>（如使用 ws，也要允许 ws://127.0.0.1:<port>；allowedDomains 支持 http/https/ws/wss scheme）。
4.4 Text 节点只要会影响渲染（characters、fontSize、fontName 等），必须先 loadFontAsync，否则就是不稳定或直接报错；这不是优化项，是可用性的门槛。

系统形态（本地最小闭环架构）
5.1 Side server（localhost）
职责是“把人类写的东西变成机器可执行的东西”。它读取 YAML，做 schema 校验、默认值填充、规范化（canonicalize），输出 JSON AST；提供一个拉取接口给插件；可选提供文件监听与推送（ws 或 SSE）。它不需要理解 Figma 细节，只需要把错误定位到 YAML 路径，给 agent 可读的反馈。
安全边界默认是本机自用：server 只绑定 127.0.0.1，不监听外网；再加一个轻量 pairing token，避免本机其他进程误操作你的画布（尤其你开了很多开发工具的时候）。

5.2 Figma 插件
插件分 UI 线程（iframe）和主线程（对文档写入）。UI 线程负责网络与展示；主线程负责 apply engine（创建/更新节点、布局与样式映射）。插件只管理一棵子树，不碰子树外的任何东西；你需要一个明确的“挂载点”（mount point），比如当前选中的 Frame，或由插件创建的一个根 Frame。

5.3 通信协议（故意简单）
插件不暴露 Figma 的“原子 API”，只暴露一条高层能力：apply(spec)。你真正要的不是“让 agent 调 figma.createRectangle()”，而是“让 agent 交付一个结构化 spec，然后得到明确的应用结果与错误”。

关键设计：受管理子树 + 增量更新（这是成败点）
6.1 Stable ID 约定
spec 中每个节点必须有稳定 id（字符串）。插件为每个渲染出来的节点写入 pluginData，至少包含 uac:id=<dslId> 与 uac:managed=true。下次 apply 时，插件优先按 uac:id 在受管理子树内定位节点并更新，而不是重建。
这条规则的意义很直接：没有 stable id，就没有 patch；没有 patch，code agent 迭代 UI 就会变成“推倒重来”，很快失去价值。

6.2 Patch 策略（自用版，不追求学术完美）
默认策略是“spec 是真相源”：受管理节点的可写属性以 spec 覆盖为准；你在 Figma 里手改受管理节点，下次 apply 会被覆盖。
为了让你偶尔手改不被冲掉，提供两个逃生口：一个是节点级别 managed: false（该节点及子树不再由系统更新），另一个是属性级别 preserve: [...]（比如 preserve: ["x","y"] 让你手挪位置不被覆盖）。V1 可以先只做 managed: false，因为它更好解释。
删除策略也要明确：默认不删除画布上“多出来的节点”，只在 spec 显式标注 prune: true 时才会删除受管理子树中、存在 uac:id 但已不在 spec 的节点。自用场景下，这能减少误删带来的心理负担。

6.3 Apply report（必须有）
每次 apply 输出 report，至少包含：创建/更新/跳过/失败数量；失败列表（dsl path、原因、建议）；降级列表（例如某些效果在当前节点类型不支持）；耗时。report 返回给 side server，side server 再把它喂给 agent，形成可闭环的“修错提示”。

V1 功能范围（刻意收窄，先保证迭代体验）
7.1 节点类型
V1 支持 Frame、Rectangle、Text。Image、Vector、Component/Instance 放到后续，因为它们会引入资源加载、组件引用与覆盖规则，很容易把第一版拖死。

7.2 布局（Figma Auto Layout 优先，而不是硬拟合 flex）
Frame 支持 Auto Layout：layoutMode(HORIZONTAL/VERTICAL)、padding、itemSpacing、主轴/交叉轴对齐、sizing（HUG/FIXED/FILL 的最小映射）。同时要遵守 Figma 的属性生效条件：只有把 layoutMode 设为 HORIZONTAL/VERTICAL 后，一系列 auto layout 属性（padding、spacing、对齐、wrap、sizing 等）才会生效；因此 apply 的执行顺序是产品级要求。
V1 可以先不做 WRAP；但如果你在 PRD 里写“响应式”，那至少 V1.1 要把 wrap（layoutWrap）纳入，否则这个词会误导。

7.3 样式（先做稳定可解释的子集）
填充先做 SOLID。不要自写 RGBA/HEX 解析器，直接允许 CSS 色值字符串，并用 figma.util.rgba / solidPaint 落地；解析失败直接作为校验错误返回。
边框做 strokeColor、strokeWeight、strokeAlign（如果你们需要 OUTSIDE/INSIDE，要写清楚哪些节点支持）。圆角 cornerRadius。透明度 opacity。
阴影 effects 做 DROP_SHADOW 与 INNER_SHADOW，参数 color/offset/blur/spread/visible。spread 的可见性在某些情况下会受节点类型与其他属性影响，因此 report 里要允许输出“已设置但可能不生效”的提示（这是为了防止你误以为系统 bug）。

7.4 文本（必须把字体当成一等公民）
Text 的 spec 需要包含 font family + style（不要只写 weight），以及 fontSize、lineHeight、letterSpacing、fills。渲染时只要要改会影响渲染的属性，就必须先 loadFontAsync；如果字体不可用，要么按你配置的 fallback 替换，要么让该节点失败并在 report 里指出缺失字体与节点路径。

7.5 渐变（建议 V1.1，而不是 V1）
如果你坚持 V1 就要渐变，那正确的落地方向不是“angle→handles”，而是生成 GradientPaint 的 gradientTransform 与 gradientStops。
但从自用效率看，V1 先把 patch 与 Auto Layout 做稳更划算；渐变是锦上添花，不是地基。

数据契约（YAML 输入 + Canonical AST 输出）
8.1 输入（YAML）原则
YAML 面向人类与 agent；字段尽量语义化，但必须能无歧义映射到 Figma。每个节点必有 id 与 type。允许写 CSS 颜色字符串。
8.2 输出（Canonical JSON AST）原则
side server 输出给插件的是“规范化后的 AST”：类型已校验、默认值已填充、字段已消歧（比如 width 的 FIXED 值已转成 number），并附带 sourceMap（AST 节点对应 YAML 路径），以便插件报错能指回原文。

下面给一份 V1 能跑的示例（不是炫技版，是可迭代版）：

version: 1
mount:
  name: UAC_Root
  reuse: true

root:
  id: weapon_card
  type: FRAME
  name: AdvancedWeaponCard
  layout:
    mode: VERTICAL
    padding: { top: 16, right: 16, bottom: 16, left: 16 }
    gap: 12
    primaryAlign: MIN
    counterAlign: CENTER
    sizing:
      width: { mode: FIXED, value: 150 }
      height: { mode: HUG }
    strokesIncludedInLayout: true
  style:
    fills:
      - type: SOLID
        color: "rgb(74 118 181 / 1)"
    cornerRadius: 12
    strokes:
      color: "#000"
      weight: 3
      align: OUTSIDE
    effects:
      - type: DROP_SHADOW
        color: "rgb(0 0 0 / 0.4)"
        offset: { x: 0, y: 8 }
        blur: 4
        spread: 0
  children:
    - id: header_row
      type: FRAME
      name: HeaderRow
      layout:
        mode: HORIZONTAL
        gap: 8
        primaryAlign: SPACE_BETWEEN
        counterAlign: CENTER
        sizing:
          width: { mode: FILL }
          height: { mode: HUG }
      style:
        fills: []
      children:
        - id: level_badge
          type: TEXT
          name: LevelBadge
          content: "Lv.3"
          text:
            font: { family: "Inter", style: "Black" }
            size: 14
            fills:
              - type: SOLID
                color: "#fff"

注意 strokesIncludedInLayout 是 Auto Layout frame 的属性，能让描边参与布局计算，类似 box-sizing:border-box；如果你要用它，就写进 schema，并只在适用节点上启用。

本地 API 设计（给 agent 的接口，不给它 Figma 原语）
V1 推荐用 HTTP + 可选 WS。HTTP 足够跑通；WS 只是让体验更丝滑。

HTTP（示例）：

GET  /v1/spec            -> 返回 canonical AST（JSON）
POST /v1/spec            -> 上传 YAML 或 AST，返回校验结果与版本号
GET  /v1/report/latest   -> 最近一次 apply report
POST /v1/pair            -> 生成/校验 pairing token（可选）

WS（可选）：

ws://127.0.0.1:<port>/v1/stream
事件：spec_updated, apply_started, apply_done, error

server 必须返回允许 origin: null 的 CORS 头（最简单就是 Access-Control-Allow-Origin: *），否则插件网络会被挡在门外。
插件 manifest 必须 allowlist 本地地址与 scheme。

插件 UI（自用就别做重 UI，但要把关键开关做出来）
插件面板只需要：连接状态（localhost 是否可达）、当前 spec 版本号、选择挂载点（Use selection / Create root）、自动应用开关（on file change apply）、一次性 Apply 按钮、最后一次 report（可复制到剪贴板）。
最重要的是“可复制的 report”，因为你要把它贴回给 agent，让它自动修错。

验收标准（可测试、可回归）
同一份 spec 连续 apply 两次，第二次不应重建整棵树；受管理节点应稳定复用（nodeId 不变），只更新变化的属性。
把 padding 从 16 改到 12，apply 后画布对应 frame 的 padding 改变，子节点相对布局合理，且没有多余节点被删除。
Text 节点在字体存在时能稳定更新 characters 与 fontSize；字体缺失时 apply 不应静默失败，report 必须指出缺失字体与节点路径。
Auto Layout 相关属性的设置必须生效；如果 layoutMode 未开启，相关属性不应被误认为“已设置成功”，report 需要能暴露这类问题（例如先后顺序错误）。
插件必须在 Design mode 下可写；在 Dev Mode 下应主动提示“只读，无法渲染”，而不是让用户碰壁。

里程碑（自用版，按风险排序）
第一阶段只做 apply engine + stable id patch + Frame/Rectangle/Text + Solid fill + 基础 Auto Layout，网络先用手动拉取（Apply 按钮），把闭环跑通。
第二阶段加入 side server 文件监听与自动 apply（debounce），让 codex/claude code 改 YAML 后几乎实时落到画布。
第三阶段再加渐变（gradientTransform+stops）与更完整 effects；这时你是在一个稳定地基上加功能，而不是边修地基边装修。
