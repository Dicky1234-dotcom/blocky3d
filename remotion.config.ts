import { Config } from "@remotion/cli/config";

Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(95);
Config.setOverwriteOutput(true);
// WebGL in headless Chrome on Windows needs ANGLE for GPU-backed rendering.
Config.setChromiumOpenGlRenderer("angle");
// Integrated GPU + 8 GB RAM: keep parallel WebGL contexts low.
Config.setConcurrency(2);
