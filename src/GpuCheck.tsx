// One-frame composition that reports which WebGL renderer headless Chrome is really using.
// scripts/gpucheck.mjs reads the "GPU_RENDERER=" console line to tell a real GPU from SwiftShader.
import React, { useMemo } from "react";
import { AbsoluteFill } from "remotion";

export const GpuCheck: React.FC = () => {
  const info = useMemo(() => {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") || canvas.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return "NO_WEBGL";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return String(renderer);
  }, []);
  console.log(`GPU_RENDERER=${info}`);
  return (
    <AbsoluteFill style={{ backgroundColor: "#111", color: "#fff", fontSize: 14, padding: 12, fontFamily: "monospace" }}>
      {info}
    </AbsoluteFill>
  );
};
