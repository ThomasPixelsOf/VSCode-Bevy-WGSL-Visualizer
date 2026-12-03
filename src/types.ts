export interface ShaderDiagnostic {
  severity: "info" | "warning" | "error";
  message: string;
  file?: string;
}

export interface PreparedShader {
  source: string;
  entryPoint: string | null;
  diagnostics: ShaderDiagnostic[];
  dependencies: string[];
  renderable: boolean;
}
