"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const preprocessor_1 = require("./bevy/preprocessor");
const template_1 = require("./webview/template");
function activate(context) {
    const command = vscode.commands.registerCommand("bevyWgslPreview.openPreview", async (resource) => {
        const shaderUri = await resolveShaderUri(resource);
        if (!shaderUri) {
            void vscode.window.showWarningMessage("Open or select a .wgsl file first.");
            return;
        }
        const panel = vscode.window.createWebviewPanel("bevyWgslPreview", `Bevy WGSL Preview: ${vscode.workspace.asRelativePath(shaderUri, false)}`, vscode.ViewColumn.Beside, {
            enableScripts: true,
            retainContextWhenHidden: true
        });
        panel.webview.html = (0, template_1.getWebviewHtml)(panel.webview);
        const autoRefresh = vscode.workspace.getConfiguration("bevyWgslPreview").get("autoRefresh", true);
        let dependencySet = new Set([shaderUri.fsPath]);
        const refresh = async () => {
            const entryPointCandidates = vscode.workspace.getConfiguration("bevyWgslPreview").get("entryPointCandidates", []) ?? [];
            const payload = await (0, preprocessor_1.prepareBevyShader)(shaderUri, entryPointCandidates);
            dependencySet = new Set(payload.dependencies);
            panel.webview.postMessage({
                type: "shaderPayload",
                payload
            });
        };
        panel.webview.onDidReceiveMessage(async (message) => {
            if (message?.type === "ready") {
                await refresh();
            }
        }, undefined, context.subscriptions);
        const docChangeListener = vscode.workspace.onDidChangeTextDocument(async (event) => {
            if (autoRefresh && dependencySet.has(event.document.uri.fsPath)) {
                await refresh();
            }
        });
        const docListener = vscode.workspace.onDidSaveTextDocument(async (document) => {
            if (autoRefresh && dependencySet.has(document.uri.fsPath)) {
                await refresh();
            }
        });
        panel.onDidDispose(() => {
            docChangeListener.dispose();
            docListener.dispose();
        });
    });
    context.subscriptions.push(command);
}
function deactivate() { }
async function resolveShaderUri(resource) {
    if (resource && resource.fsPath.endsWith(".wgsl")) {
        return resource;
    }
    const active = vscode.window.activeTextEditor?.document.uri;
    if (active?.fsPath.endsWith(".wgsl")) {
        return active;
    }
    const selected = await vscode.window.showOpenDialog({
        canSelectFiles: true,
        canSelectFolders: false,
        canSelectMany: false,
        filters: {
            WGSL: ["wgsl"]
        },
        openLabel: "Preview WGSL shader"
    });
    return selected?.[0];
}
//# sourceMappingURL=extension.js.map