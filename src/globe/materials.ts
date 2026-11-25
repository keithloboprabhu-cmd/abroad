import { ShaderMaterial, Vector3 } from "three";
import { hexToRgb } from "@/design/tokens";
import { matteFragment, matteVertex } from "./shaders/matte";

export const vec3FromHex = (hex: string) => new Vector3(...hexToRgb(hex));

/** Dotted for ideas, solid for everything committed. */
export const RIBBON_MODE = { idea: 0, planned: 1 } as const;

interface MatteOptions {
  color: string;
  mode?: number;
  baseRadius?: number;
  length?: number;
  alpha?: number;
}

/** A matte, studio-lit material for ribbons, shadows and pins. */
export function makeMatte(o: MatteOptions): ShaderMaterial {
  const alpha = o.alpha ?? 1;
  return new ShaderMaterial({
    vertexShader: matteVertex,
    fragmentShader: matteFragment,
    transparent: alpha < 1,
    depthWrite: alpha >= 1,
    uniforms: {
      uColorA: { value: vec3FromHex(o.color) },
      uMode: { value: o.mode ?? 1 },
      uBaseRadius: { value: o.baseRadius ?? 0 },
      uThick: { value: 1 },
      uLength: { value: o.length ?? 1 },
      uDash: { value: 0.012 },
      uProgress: { value: 1 },
      uAlpha: { value: alpha },
      uFade: { value: vec3FromHex(o.color) },
      uDim: { value: 0 },
    },
  });
}
