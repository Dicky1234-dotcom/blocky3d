import React from "react";
import { Composition } from "remotion";
import { BlockyTest } from "./BlockyTest";
import { GpuCheck } from "./GpuCheck";
import { Director, DirectorProps, directorDuration } from "./director/Director";
import { DURATION_S, FPS, HEIGHT, WIDTH } from "./timeline";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="BlockyTest" component={BlockyTest} durationInFrames={DURATION_S * FPS} fps={FPS} width={WIDTH} height={HEIGHT} defaultProps={{ quality: "preview" as const }} />
    <Composition
      id="Director"
      component={Director}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
      durationInFrames={directorDuration("demo", FPS)}
      defaultProps={{ storyboard: "demo", quality: "preview" } as DirectorProps}
      calculateMetadata={({ props }) => ({ durationInFrames: directorDuration(props.storyboard, FPS) })}
    />
    <Composition id="GpuCheck" component={GpuCheck} durationInFrames={1} fps={1} width={640} height={120} />
  </>
);
