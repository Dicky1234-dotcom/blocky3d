import React from "react";
import { Composition } from "remotion";
import { BlockyTest } from "./BlockyTest";
import { GpuCheck } from "./GpuCheck";
import { DURATION_S, FPS, HEIGHT, WIDTH } from "./timeline";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="BlockyTest" component={BlockyTest} durationInFrames={DURATION_S * FPS} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ quality: "preview" as const }} />
    <Composition id="GpuCheck" component={GpuCheck} durationInFrames={1} fps={1} width={640} height={120} />
  </>
);
