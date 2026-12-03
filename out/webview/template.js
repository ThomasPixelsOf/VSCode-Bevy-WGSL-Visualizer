"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getWebviewHtml = getWebviewHtml;
function getWebviewHtml(webview) {
    const nonce = createNonce();
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; img-src ${webview.cspSource} https: data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"
  />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bevy WGSL Preview</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #09111f;
      --panel: rgba(12, 24, 44, 0.92);
      --panel-2: rgba(18, 34, 59, 0.92);
      --border: rgba(144, 190, 255, 0.2);
      --text: #e8f1ff;
      --muted: #94a8c9;
      --accent: #7dd3fc;
      --warn: #fbbf24;
      --error: #f87171;
      --ok: #86efac;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(circle at top left, rgba(125, 211, 252, 0.18), transparent 28%),
        radial-gradient(circle at bottom right, rgba(56, 189, 248, 0.16), transparent 24%),
        linear-gradient(160deg, #050a13, #0b1220 55%, #111b2b);
      color: var(--text);
      font-family: Consolas, "Courier New", monospace;
      display: grid;
      grid-template-columns: minmax(360px, 1.3fr) minmax(280px, 0.9fr);
    }

    .left,
    .right {
      padding: 16px;
      gap: 16px;
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }

    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
      backdrop-filter: blur(10px);
    }

    .toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 14px;
      border-bottom: 1px solid var(--border);
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.03), transparent);
    }

    .title {
      font-size: 13px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--accent);
    }

    .badge {
      font-size: 12px;
      padding: 4px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      color: var(--muted);
    }

    .render-wrap {
      position: relative;
      flex: 1;
      min-height: 360px;
      background: linear-gradient(180deg, rgba(3, 11, 23, 0.9), rgba(7, 16, 31, 0.96));
    }

    canvas {
      display: block;
      width: 100%;
      height: 100%;
      min-height: 360px;
    }

    .overlay {
      position: absolute;
      left: 12px;
      right: 12px;
      bottom: 12px;
      padding: 10px 12px;
      border-radius: 12px;
      background: rgba(4, 9, 18, 0.82);
      border: 1px solid var(--border);
      color: var(--muted);
      font-size: 12px;
      white-space: pre-wrap;
      max-height: 40%;
      overflow: auto;
    }

    .list,
    pre {
      margin: 0;
      padding: 12px 14px;
      font-size: 12px;
      line-height: 1.5;
    }

    .list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 220px;
      overflow: auto;
    }

    .item {
      padding: 8px 10px;
      border-radius: 10px;
      background: var(--panel-2);
      border: 1px solid rgba(144, 190, 255, 0.12);
      overflow-wrap: anywhere;
    }

    .info { color: var(--muted); }
    .warning { color: var(--warn); }
    .error { color: var(--error); }
    .success { color: var(--ok); }

    pre {
      overflow: auto;
      flex: 1;
      background: rgba(3, 10, 18, 0.76);
    }

    @media (max-width: 980px) {
      body {
        grid-template-columns: 1fr;
      }

      .left,
      .right {
        min-height: auto;
      }
    }
  </style>
</head>
<body>
  <section class="left">
    <div class="card" style="flex:1;">
      <div class="toolbar">
        <div class="title">Render Preview</div>
        <div id="status" class="badge">Idle</div>
      </div>
      <div class="render-wrap">
        <canvas id="canvas"></canvas>
        <div id="overlay" class="overlay">Waiting for shader data...</div>
      </div>
    </div>
  </section>
  <section class="right">
    <div class="card">
      <div class="toolbar">
        <div class="title">Diagnostics</div>
        <div id="diag-count" class="badge">0</div>
      </div>
      <div id="diagnostics" class="list"></div>
    </div>
    <div class="card">
      <div class="toolbar">
        <div class="title">Dependencies</div>
        <div id="dep-count" class="badge">0</div>
      </div>
      <div id="dependencies" class="list"></div>
    </div>
    <div class="card" style="flex:1;">
      <div class="toolbar">
        <div class="title">Expanded Shader</div>
        <div id="entry-point" class="badge">No entry point</div>
      </div>
      <pre id="source"></pre>
    </div>
  </section>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const canvas = document.getElementById("canvas");
    const overlay = document.getElementById("overlay");
    const statusEl = document.getElementById("status");
    const diagCountEl = document.getElementById("diag-count");
    const depCountEl = document.getElementById("dep-count");
    const entryPointEl = document.getElementById("entry-point");
    const diagnosticsEl = document.getElementById("diagnostics");
    const dependenciesEl = document.getElementById("dependencies");
    const sourceEl = document.getElementById("source");

    let device;
    let context;
    let format;
    let uniformBuffer;
    let bindGroup;
    let pipeline;
    let animationFrame = 0;
    let startTime = performance.now();
    let currentShader = null;
    let resizeObserver;

    async function ensureGpu() {
      if (!navigator.gpu) {
        throw new Error("WebGPU is not available in this VS Code webview.");
      }

      if (device) {
        return;
      }

      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) {
        throw new Error("Unable to get a WebGPU adapter.");
      }

      device = await adapter.requestDevice();
      context = canvas.getContext("webgpu");
      format = navigator.gpu.getPreferredCanvasFormat();
      context.configure({
        device,
        format,
        alphaMode: "opaque"
      });

      uniformBuffer = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      });

      resizeObserver = new ResizeObserver(() => resizeCanvas());
      resizeObserver.observe(canvas);
      resizeCanvas();
    }

    function resizeCanvas() {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
    }

    function setStatus(text) {
      statusEl.textContent = text;
    }

    function setOverlay(text) {
      overlay.textContent = text;
    }

    function renderList(target, items, formatter) {
      target.innerHTML = "";
      if (!items.length) {
        const empty = document.createElement("div");
        empty.className = "item info";
        empty.textContent = "None";
        target.appendChild(empty);
        return;
      }

      for (const item of items) {
        const el = document.createElement("div");
        el.className = "item " + (item.severity || "info");
        el.textContent = formatter(item);
        target.appendChild(el);
      }
    }

    async function compileAndRender(payload) {
      currentShader = payload;
      sourceEl.textContent = payload.source;
      entryPointEl.textContent = payload.entryPoint || "No entry point";
      diagCountEl.textContent = String(payload.diagnostics.length);
      depCountEl.textContent = String(payload.dependencies.length);

      renderList(diagnosticsEl, payload.diagnostics, (item) => {
        return item.file ? "[" + item.severity + "] " + item.message + "\\n" + item.file : "[" + item.severity + "] " + item.message;
      });

      renderList(
        dependenciesEl,
        payload.dependencies.map((dep) => ({ severity: "info", value: dep })),
        (item) => item.value
      );

      if (!payload.renderable || !payload.entryPoint) {
        setStatus("Inspect only");
        setOverlay("Shader prepared, but no renderable fragment entry point was found.");
        cancelAnimationFrame(animationFrame);
        return;
      }

      try {
        await ensureGpu();
        resizeCanvas();

        const shaderModule = device.createShaderModule({
          code: createPreviewShader(payload.source, payload.entryPoint)
        });

        const shaderInfo = await shaderModule.getCompilationInfo();
        const errors = shaderInfo.messages.filter((message) => message.type === "error");
        if (errors.length) {
          const text = errors.map((message) => {
            return message.lineNum + ":" + message.linePos + " " + message.message;
          }).join("\\n");
          setStatus("Compile error");
          setOverlay(text);
          return;
        }

        const bindGroupLayout = device.createBindGroupLayout({
          entries: [
            {
              binding: 0,
              visibility: GPUShaderStage.FRAGMENT,
              buffer: { type: "uniform" }
            }
          ]
        });

        const pipelineLayout = device.createPipelineLayout({
          bindGroupLayouts: [bindGroupLayout]
        });

        pipeline = device.createRenderPipeline({
          layout: pipelineLayout,
          vertex: {
            module: shaderModule,
            entryPoint: "preview_vertex"
          },
          fragment: {
            module: shaderModule,
            entryPoint: "preview_fragment",
            targets: [{ format }]
          },
          primitive: {
            topology: "triangle-list"
          }
        });

        bindGroup = device.createBindGroup({
          layout: bindGroupLayout,
          entries: [
            {
              binding: 0,
              resource: { buffer: uniformBuffer }
            }
          ]
        });

        setStatus("Rendering");
        setOverlay("Preview active. Uniforms available: time, resolution.");
        startTime = performance.now();
        cancelAnimationFrame(animationFrame);
        frame();
      } catch (error) {
        setStatus("Runtime error");
        setOverlay(String(error instanceof Error ? error.message : error));
      }
    }

    function frame() {
      if (!device || !context || !pipeline || !bindGroup) {
        return;
      }

      const elapsed = (performance.now() - startTime) / 1000;
      const uniforms = new Float32Array([elapsed, canvas.width, canvas.height, 0]);
      device.queue.writeBuffer(uniformBuffer, 0, uniforms.buffer);

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            loadOp: "clear",
            storeOp: "store",
            clearValue: { r: 0.02, g: 0.03, b: 0.06, a: 1.0 }
          }
        ]
      });

      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(6, 1, 0, 0);
      pass.end();

      device.queue.submit([encoder.finish()]);
      animationFrame = requestAnimationFrame(frame);
    }

    function createPreviewShader(userShader, entryPoint) {
      return \`
struct PreviewUniforms {
  time: f32,
  resolution_x: f32,
  resolution_y: f32,
  _padding: f32,
}

@group(0) @binding(0)
var<uniform> preview_uniforms: PreviewUniforms;

struct PreviewVertexOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@vertex
fn preview_vertex(@builtin(vertex_index) vertex_index: u32) -> PreviewVertexOut {
  var positions = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(-1.0, 1.0),
    vec2<f32>(1.0, -1.0),
    vec2<f32>(1.0, 1.0)
  );

  let pos = positions[vertex_index];
  var out: PreviewVertexOut;
  out.position = vec4<f32>(pos, 0.0, 1.0);
  out.uv = pos * 0.5 + vec2<f32>(0.5, 0.5);
  return out;
}

\${userShader}

@fragment
fn preview_fragment(in: PreviewVertexOut) -> @location(0) vec4<f32> {
  let resolution = vec2<f32>(preview_uniforms.resolution_x, preview_uniforms.resolution_y);
  let _time = preview_uniforms.time;
  let _uv = in.uv;
  let _frag_coord = vec4<f32>(in.uv * resolution, 0.0, 1.0);
  return \${entryPoint}();
}
\`;
    }

    window.addEventListener("message", async (event) => {
      const message = event.data;
      if (message.type === "shaderPayload") {
        await compileAndRender(message.payload);
      }
    });

    vscode.postMessage({ type: "ready" });
  </script>
</body>
</html>`;
}
function createNonce() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let value = "";
    for (let index = 0; index < 32; index += 1) {
        value += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return value;
}
//# sourceMappingURL=template.js.map