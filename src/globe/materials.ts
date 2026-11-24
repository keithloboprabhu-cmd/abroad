import { ShaderMaterial, Vector3 } from "three";
import { hexToRgb } from "@/design/tokens";
import { matteFragment, matteVertex } from "./shaders/matte";

export const vec3FromHex = (hex: string) => new Vector3(...hexToRgb(hex));

export const RIBBON_MODE = { idea: 0, planned: 1, booked: 2 } as const;

interface MatteOptions {
  color: string;
  colorB?: string;
  colorC?: string;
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
      uColorB: { value: vec3FromHex(o.colorB ?? o.color) },
      uColorC: { value: vec3FromHex(o.colorC ?? o.color) },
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
