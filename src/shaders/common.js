// Shared GLSL: header, light, sky, distant land, fog and shadows.
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;
export const PANO = `
const float EL0 = -1.45, EL1 = .60;
vec2 panoUv(vec3 d){ return vec2(atan(d.z,d.x)/6.2831853+.5, (asin(clamp(d.y,-1.,1.))-EL0)/(EL1-EL0)); }
`;
export const SKY = PANO + `
uniform vec3 uSun, uSunCol, uAmb, uZen, uHor, uGlow, uBounce;
uniform sampler2D uPano, uNoise;
uniform float uCloud, uFogLen, uTime;
vec3 skyGrad(vec3 d){
  float h = max(d.y,0.), s = max(dot(d,uSun),0.);
  vec3 c = mix(uHor,uZen,1.-exp(-h*3.4)); c = mix(c,uZen*.62,smoothstep(.35,1.,h));
  return c + uGlow*(pow(s,4.)*.22+pow(s,36.)*.42)*(1.-.4*h);
}
// Windswept cirrus and lenticular bands on a plane high above, plus low cumulus near the horizon.
vec4 clouds(vec3 d){
  if(d.y<.015) return vec4(0.);
  vec2 q = d.xz/(d.y+.10); float t = uTime*.0035*(1.+uCloud*2.5);
  vec2 w = vec2(texture(uNoise,q*.035+t*.4).a, texture(uNoise,q*.035+.37-t*.3).a)-.5;
  float a = texture(uNoise, vec2(q.x*.055+q.y*.03+t, q.y*.12-q.x*.02)+w*.12).a;
  float b = texture(uNoise, vec2(q.x*.16+t*2.2, q.y*.42)+w*.30).a, c = texture(uNoise, q*.9+w*.6+t*3.).a;
  float den = a*.62+b*.27+c*.11, m = smoothstep(.60-.17*uCloud,.80-.10*uCloud,den)*smoothstep(.015,.16,d.y);
  float s = max(dot(d,uSun),0.), lit = .62+.38*smoothstep(.2,.8,b)+pow(s,6.)*.7;
  return vec4((uSunCol*.27*lit+uAmb*.40)*m, m)*.92;
}
vec3 backdrop(vec3 d, float lod){
  vec4 cl = lod<1. ? clouds(d) : vec4(0.);
  float s = max(dot(d,uSun),0.);
  vec3 col = (skyGrad(d)+uSunCol*(smoothstep(.99955,.9998,s)*14.+pow(s,1100.)*1.8))*(1.-cl.a)+cl.rgb;
  vec4 p = textureLod(uPano, panoUv(d), lod);
  return col*(1.-p.a)+p.rgb;
}
vec3 fogColor(vec3 d){ return mix(skyGrad(normalize(vec3(d.x,max(d.y,.03),d.z))), uHor, .35); }
vec3 fogged(vec3 col, vec3 d, float dist){ float x = dist/uFogLen; return mix(fogColor(d), col, exp(-x*x-x*.6)); }
`;
export const SHADOW = `
uniform sampler2DShadow uShadow; uniform mat4 uShadowM; uniform float uShadowTexel;
float shadowAt(vec3 rel, float bias){
  vec3 s = (uShadowM*vec4(rel,1.)).xyz*.5+.5; vec2 e = abs(s.xy-.5);
  float edge = smoothstep(.5,.42,max(e.x,e.y)); if(edge<=0.) return 1.;
  s.z -= bias; float r = 0., a = fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831;
  mat2 m = mat2(cos(a),sin(a),-sin(a),cos(a));
  for(int i=0;i<8;i++){ float t = (float(i)+.5)/8., g = float(i)*2.39996; r += texture(uShadow, vec3(s.xy+m*vec2(cos(g),sin(g))*sqrt(t)*uShadowTexel*2.4, s.z)); }
  return mix(1., r/8., edge);
}`;
export const FULL_VS = HEAD + `
out vec2 vUv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = p; gl_Position = vec4(p*2.-1.,1.,1.); }`;
export const SKY_FS = HEAD + SKY + `
uniform vec3 uRight, uUp, uFwd; uniform vec2 uTan; in vec2 vUv; out vec4 o;
void main(){ vec2 q = (vUv*2.-1.)*uTan; o = vec4(backdrop(normalize(uFwd+uRight*q.x+uUp*q.y), 0.), 1.); }`;
