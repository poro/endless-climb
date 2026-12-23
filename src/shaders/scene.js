// Rock, people and props, sea and forest floor, grab rings, chalk and spray, and the final grade.
import { HEAD, SKY, SHADOW } from './common.js';

export const ROCK_VS = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aE;
uniform mat4 uVP; uniform vec3 uOff, uOrg; uniform float uScale;
out vec3 vPos, vN, vW; out vec4 vC; out vec2 vE;
void main(){ vPos = aP*uScale+uOff; vW = aP*uScale+uOrg; vN = aN; vC = aC; vE = aE.xy; gl_Position = uVP*vec4(vPos,1.); }`;
export const ROCK_FS = HEAD + SKY + SHADOW + `
uniform sampler2D uRock; uniform vec3 cA, cB, cC, uStreak; uniform float uStrata, uStreaks, uBump, uKind, uWet, uFar;
in vec3 vPos, vN, vW; in vec4 vC; in vec2 vE; out vec4 o;
vec3 bump(vec3 P, vec3 w, float s, out vec2 hc){
  vec4 z = texture(uRock,P.xy*s), x = texture(uRock,P.zy*s+.31), y = texture(uRock,P.xz*s+.67);
  hc = z.ba*w.z+x.ba*w.x+y.ba*w.y; z.rg = z.rg*2.-1.; x.rg = x.rg*2.-1.; y.rg = y.rg*2.-1.;
  return vec3(z.r,z.g,0.)*w.z+vec3(0.,x.g,x.r)*w.x+vec3(y.r,0.,y.g)*w.y;
}
void main(){
  float dist = length(vPos); vec3 V = -vPos/dist, N0 = normalize(vN), N = N0;
  if(vE.y>.5 && dot(N,V)<-.25) N = N0 = -N;
  vec3 w = pow(abs(N0),vec3(4.)); w /= w.x+w.y+w.z; float hold = vE.y, nr = smoothstep(60.,12.,dist);
  vec2 a, b, c; vec3 bm = bump(vW,w,.085,a)*1.25*(1.-hold*.7)+bump(vW+3.7,w,.37,b)*.85*(1.-hold*.25)+bump(vW+9.1,w,1.55,c)*(.60+.25*hold)*nr;
  N = normalize(N0+bm*uBump*(1.-uFar*.4));
  // Colour: broad patches, iron, bedding, water streaks, then grain.
  vec4 m = texture(uNoise,vW.xy*.021+.13), m2 = texture(uNoise,vW.xy*.11+vW.z*.07);
  vec3 col = mix(cA,cB,smoothstep(.36,.66,m.a*.6+m2.a*.4)); col = mix(col,cC,smoothstep(.56,.80,m.r*.55+m2.r*.45+(a.x-.5)*.3)*.75);
  float bed = sin(vW.y*(uKind>1.5?5.2:7.5)+m2.a*7.+vW.x*.35)*.5+.5; col *= 1.-uStrata*.42*smoothstep(.55,.95,bed)*(.5+b.x)*(.4+.9*m.r);
  float sk = texture(uNoise,vec2(vW.x*.23+m.a*.12,vW.y*.011+.4)).a*.65+texture(uNoise,vec2(vW.x*.71,vW.y*.028)).r*.35;
  float st = smoothstep(.50,.68,sk)*uStreaks*(1.-hold*.6); col = mix(col,uStreak,st*.72);
  float pale = smoothstep(.44,.30,sk); col = mix(col,col*1.28+.02,pale*.7);
  col *= .62+.76*mix(b.x,c.x,.5)*(.8+.4*a.x);
  if(uKind<.5||uKind>2.5){ float g = texture(uNoise,vW.xy*2.9+vW.z*2.).b, g2 = texture(uNoise,vW.xy*1.7).a; col *= mix(1.,.89+.22*g,nr); col += .07*smoothstep(.68,.85,g2)*nr; }
  float crack = clamp(a.y*(1.-hold)+b.y*.75*(1.-hold*.8)+c.y*.35*nr*(1.-hold*.7),0.,1.); col *= 1.-crack*.72;
  if(uKind>.5&&uKind<1.5) col = mix(col, vec3(.42,.12,.035), smoothstep(.35,.9,crack)*.30);
  if(uKind>1.5&&uKind<2.5){ float ms = smoothstep(.52,.72,m2.a+N0.y*.55)*smoothstep(-.1,.4,N.y+.15); col = mix(col, vec3(.13,.17,.04)*(.6+c.x), ms*.75*(1.-hold)); }
  col *= vC.rgb*mix(1.,.50+.66*smoothstep(-.80,.35,N0.y),hold);                 // type tint, baked contact shadow, dark undersides
  float cn = texture(uNoise,vW.xy*.83+vW.z*.6).a, cf = texture(uNoise,vW.xy*3.1+vW.zy*1.7).r, ch = vC.a; ch *= smoothstep(.33,.64,cn*.45+cf*.30+c.x*.25+ch*.16);
  col = mix(col, vec3(.80,.785,.75)*(.72+.5*c.x), clamp(ch,0.,1.)*.80);         // chalk: rubbed on, worn off, never a coat of paint
  float wet = 0.; if(uWet>-900.){ float hy = vW.y-uWet; wet = smoothstep(2.6+m2.a*1.6,.2,hy); col = mix(col, vec3(.10,.085,.05), wet*.72); col = mix(col, vec3(.85,.84,.78), smoothstep(.5,.0,abs(hy-3.3-m2.a*1.4))*.22); }
  float ao = vE.x*(.55+.55*mix(a.x,b.x,.6))*(1.-crack*.5);
  float sh = shadowAt(vPos+N0*.05,.0016), nl = max(dot(N,uSun),0.)*smoothstep(-.12,.12,dot(N0,uSun));
  vec3 L = uSunCol*nl*sh + (uAmb*(.68+.40*N.y+.14*N.z)+uBounce*max(.55-N.y*.75,0.)+uSunCol*.055)*ao;
  col *= L;
  vec3 Hh = normalize(V+uSun); col += uSunCol*pow(max(dot(N,Hh),0.),mix(22.,90.,wet))*(.018+wet*.35)*sh;
  if(uKind<.5||uKind>2.5){ float sp = texture(uNoise,vW.xy*5.3+vW.zz*3.).b; col += uSunCol*smoothstep(.93,.99,sp)*pow(max(dot(N,Hh),0.),5.)*.55*sh*nr; }
  o = vec4(fogged(col,-V,dist),1.);
}`;

export const MODEL_VS = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aE;
uniform mat4 uVP; uniform vec3 uOff; uniform float uTime;
out vec3 vPos, vN, vL; out vec4 vC, vE;
void main(){ vec3 p = aP; if(aE.w<-.5) p.xz += vec2(sin(uTime*1.1+p.x*.3),cos(uTime*.9+p.z*.3))*.05*max(p.y*.08,0.); vPos = p+uOff; vL = aP; vN = aN; vC = aC; vE = aE; gl_Position = uVP*vec4(vPos,1.); }`;
export const MODEL_FS = HEAD + SKY + SHADOW + `
in vec3 vPos, vN, vL; in vec4 vC, vE; out vec4 o;
void main(){
  float dist = length(vPos); vec3 V = -vPos/dist, N = normalize(vN), c = vC.rgb; float gloss = vC.a, ao = 1.; bool leaf = vE.w<-.5;
  if(leaf){
    vec3 q = vL*.55; float n = texture(uNoise,q.xy+q.z*.6).a*.6+texture(uNoise,q.zy*2.6+q.x).r*.4;
    if(n < .47+.16*(1.-abs(dot(N,V)))) discard; c *= .55+1.5*(n-.35); ao = .5+.5*clamp(N.y*.5+.5,0.,1.); N = normalize(N+(vec3(texture(uNoise,q.xy*3.).r,texture(uNoise,q.zy*3.).r,n)-.5)*1.6);
  } else if(dot(N,V)<-.3) N = -N;
  float mt = vE.z, skin = step(.5,mt)*step(mt,1.5);                            // 1 skin, 2 cloth, 3 hair
  if(mt>.5&&!leaf){
    vec2 q = mt<1.5 ? vE.xy*vec2(1.,.6) : mt<2.5 ? vec2(vE.x+vE.y*.5,vE.y*.7) : vec2(vE.x*5.+vE.y*.6,vE.y*.35); float n = mt<1.5 ? texture(uNoise,q).a : mt<2.5 ? texture(uNoise,q).a*.8+texture(uNoise,q*vec2(3.,2.)).a*.2 : texture(uNoise,q).a, hh = n*(mt<1.5 ? .006 : mt<2.5 ? .030 : .012);
    vec3 px = dFdx(vPos), py = dFdy(vPos), r1 = cross(py,N), r2 = cross(N,px); float dt = dot(px,r1); vec3 gr = sign(dt)*(dFdx(hh)*r1+dFdy(hh)*r2); vec3 bn = abs(dt)*N-gr; if(dot(bn,bn)>1e-20) N = normalize(mix(N,normalize(bn),.85));
    c *= mt<1.5 ? .90+.20*n : mt<2.5 ? .70+.60*n : .35+1.35*n;
  }
  float sh = shadowAt(vPos+N*.02,.0010), nl = dot(N,uSun), wrap = leaf ? .5 : skin>.5 ? .30 : .16, d = max((nl+wrap)/(1.+wrap),0.);
  float rim = pow(1.-max(dot(N,V),0.),3.);
  vec3 col = c*(uSunCol*d*sh+uAmb*(.62+.38*N.y)*ao+uBounce*max(.5-N.y*.6,0.)*ao+uSunCol*.05);
  col += skin*c*vec3(.55,.10,.03)*uSunCol*.22*smoothstep(-.35,.1,nl)*smoothstep(.55,.1,nl);
  if(leaf) col += c*uSunCol*pow(max(dot(-V,uSun)*.5+.5,0.),3.)*.45*ao;
  col += (uAmb*.35+uSunCol*.10*sh)*rim*(c*.7+.06);
  vec3 H = normalize(V+uSun); col += uSunCol*pow(max(dot(N,H),0.),mix(10.,200.,gloss))*mix(.012,1.5,gloss*gloss)*sh;
  if(gloss>.5) col = mix(col, skyGrad(reflect(-V,N)), gloss*gloss*(.06+.4*rim));
  o = vec4(fogged(col,-V,dist),1.);
}`;
export const DEPTH_VS = HEAD + `
layout(location=0) in vec3 aP; uniform mat4 uVP; uniform vec3 uOff; void main(){ gl_Position = uVP*vec4(aP+uOff,1.); }`;
export const DEPTH_FS = HEAD + `void main(){}`;

/** One big quad: the Mediterranean, or the forest floor. */
export const FLOOR_VS = HEAD + `
uniform mat4 uVP; uniform float uDown, uSize; out vec3 vPos;
void main(){ vec2 q = vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vPos = vec3(q.x*uSize,-uDown,q.y*uSize); gl_Position = uVP*vec4(vPos,1.); }`;
export const SEA_FS = HEAD + SKY + SHADOW + `
uniform vec3 uEye; uniform vec3 uSplash; uniform float uArete; in vec3 vPos; out vec4 o;
float wv(vec2 p, float t){ return texture(uNoise,p*.031+vec2(t*.011,t*.006)).a*1.5+texture(uNoise,p*.083+vec2(-t*.017,t*.012)).a*.62+texture(uNoise,p*.29+vec2(t*.034,-t*.021)).r*.17+texture(uNoise,p*.83+vec2(-t*.05,-t*.06)).r*.05; }
void main(){
  float dist = length(vPos); vec3 V = -vPos/dist; vec2 P = vPos.xz+uEye.xz; float t = uTime;
  float e = .10+dist*.004, h = wv(P,t), am = 1./(1.+dist*.010);
  vec2 g = vec2(wv(P+vec2(e,0.),t)-h, wv(P+vec2(0.,e),t)-h)/e;
  float rs = length(P-uSplash.xy), rt = uTime-uSplash.z; if(rt>0.&&rt<5.){ float rr = rt*3.4, k = (exp(-pow((rs-rr)*1.1,2.))+.7*exp(-pow((rs-rr*.55)*1.3,2.)))*exp(-rt*.55)*smoothstep(0.,.15,rt); g += (P-uSplash.xy)/max(rs,.1)*k*sin((rs-rr)*6.)*1.6; }
  vec3 N = normalize(vec3(-g.x*1.15*am,1.,-g.y*1.15*am));
  // Distance from the cliff foot gives the depth of the water.
  float ar = uArete-P.x, d = ar>0. ? P.y+ar*ar*1.25+ar*.35 : P.y; d = ar>0. ? min(d/(1.+ar*2.2), length(vec2(ar*.6,max(P.y,0.)))+3.) : d;
  float shelf = smoothstep(70.,3.,d+22.*(texture(uNoise,P*.013).a-.5)*2.), deep = 1.-shelf;
  vec2 rf = P+N.xz*2.2; float rk = smoothstep(.50,.66,texture(uNoise,rf*.035).a*.7+texture(uNoise,rf*.13).r*.3), ca = 0.;
  { vec2 q = rf*.16; float c1 = texture(uNoise,q+vec2(t*.013,t*.009)).g, c2 = texture(uNoise,q*1.13+vec2(-t*.011,t*.012)+.3).g; ca = pow(min(c1,c2),5.)*3.; }
  vec3 sand = mix(vec3(.075,.52,.50),vec3(.012,.17,.23),rk*.85)*(1.+ca*.9), blue = mix(vec3(.008,.115,.235),vec3(.02,.24,.36),texture(uNoise,P*.004).a);
  vec3 body = mix(blue, sand, pow(shelf,1.35)); body *= (uSunCol*.33*max(uSun.y,.2)+uAmb*.35)*1.12;
  body += vec3(.02,.20,.18)*max(h-1.18,0.)*(.6+shelf)*uSunCol*.35;
  float F = .02+.98*pow(1.-max(dot(N,V),0.),5.); vec3 R = reflect(-V,N); R.y = abs(R.y)+.02; R = normalize(R);
  float sh = dist<60. ? shadowAt(vPos+vec3(0,.05,0),.002) : 1.; vec3 sky = skyGrad(R); float arf = 0.;
  for(int i=0;i<2;i++){                                                       // the arch stands in the water: mirror its two legs, lace them with foam
    vec2 ct = vec2(-92.,-46.)+(float(i)*2.-1.)*19.5*vec2(.5,-.87), v = ct-P, rd = normalize(R.xz); float al = dot(v,rd), pr = abs(v.x*rd.y-v.y*rd.x), hy = al*R.y/max(length(R.xz),.05);
    sky = mix(sky, vec3(.42,.25,.09)*(uSunCol*.20+uAmb*.4), smoothstep(10.,7.,pr)*step(0.,al)*smoothstep(24.,15.,hy)*.85);
    arf = max(arf, smoothstep(14.5,9.5,length(v))); body *= 1.-.45*smoothstep(22.,9.,length(v)); }
  vec3 col = mix(body*(.45+.55*sh), sky, clamp(F,0.,.85));
  vec3 H = normalize(V+uSun); float sp = pow(max(dot(N,H),0.),420.)*2.6+pow(max(dot(N,H),0.),60.)*.10; float tw = texture(uNoise,P*1.9+t*.13).r; col += uSunCol*sp*(.35+2.4*smoothstep(.55,.75,tw))*sh;
  // Foam: a lace that breathes against the rock, a few whitecaps, and the splash.
  float lace = texture(uNoise,P*.17+N.xz*.35+t*.007).g*.6+texture(uNoise,P*.47-t*.011).a*.4, sw = sin(t*.9+P.x*.25)*.5+.5;
  float fo = smoothstep(1.9+1.3*sw,.1,d)*smoothstep(.40,.66,lace+.06)*.9+smoothstep(7.5+2.*sw,4.,d)*smoothstep(3.,5.,d)*smoothstep(.60,.80,lace)*.55;
  fo += arf*smoothstep(.35,.65,lace+.1); fo += smoothstep(1.52,1.68,h)*smoothstep(.5,.75,lace)*.5*smoothstep(400.,60.,dist);
  if(rt>0.&&rt<7.) { float rr = rt*3.4; fo += smoothstep(1.2+rt*2.0,.2,rs)*smoothstep(.30+rt*.06,.62+rt*.04,lace+.06)*exp(-rt*.35)*1.3+exp(-pow((rs-rr)*1.6,2.))*exp(-rt*.8)*smoothstep(.30,.6,lace+.1)*1.1; }
  col = mix(col, vec3(.93,.97,.98)*(uSunCol*.27*(.4+.6*sh)+uAmb*.68), clamp(fo,0.,1.)*.92);
  vec3 hz = mix(skyGrad(normalize(vec3(-V.x,.03,-V.z))),uHor,.4); col = mix(col,hz,1.-exp(-pow(dist/3400.,1.3)));
  o = vec4(col,1.);
}`;
export const FOREST_FS = HEAD + SKY + SHADOW + `
uniform vec3 uEye; in vec3 vPos; out vec4 o;
void main(){
  float dist = length(vPos); vec3 V = -vPos/dist; vec2 P = vPos.xz+uEye.xz;
  float a = texture(uNoise,P*.045).a, b = texture(uNoise,P*.31).r, c = texture(uNoise,P*1.3).a, l = texture(uNoise,P*2.7).b;
  vec3 col = mix(vec3(.21,.105,.035),vec3(.36,.19,.06),l)*(.35+1.25*b); col = mix(col,vec3(.46,.34,.19)*(.6+.6*c),smoothstep(.54,.66,a)); 
  col = mix(col,vec3(.075,.165,.020)*(.35+1.5*c),smoothstep(.50,.62,texture(uNoise,P*.09+.4).a+(c-.5)*.3)*.9);
  float dap = smoothstep(.44,.60,texture(uNoise,P*.075+vec2(uTime*.0012,0.)).a*.6+texture(uNoise,P*.22).r*.4), sh = shadowAt(vPos+vec3(0,.05,0),.002);
  float rock = smoothstep(2.2,.2,P.y);
  col *= uSunCol*uSun.y*mix(.05,1.25,dap)*sh+uAmb*(.75-.35*rock);
  o = vec4(mix(fogColor(-V)*vec3(.46,.56,.30), col, exp(-pow(dist/85.,1.6))),1.);
}`;

/** Affordance marks. 0 reachable ring, 1 turning broken ring (dyno), 2 target reticle, 3 charge arc, 4 5 6 chevrons left, right, up,
 *  7 dot, 8 beat ticks on a crack. */
export const MARK_VS = HEAD + `
layout(location=0) in vec4 aI; layout(location=1) in vec4 aJ;                // centre + size; colour + kind + alpha
uniform mat4 uVP; uniform vec3 uRight, uUp; out vec2 vQ; out vec4 vJ;
void main(){ vQ = vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vJ = aJ; gl_Position = uVP*vec4(aI.xyz+(uRight*vQ.x+uUp*vQ.y)*aI.w,1.); }`;
export const MARK_FS = HEAD + `
uniform float uTime; in vec2 vQ; in vec4 vJ; out vec4 o;
void main(){
  float r = length(vQ), aa = fwidth(r)*1.2, kind = floor(vJ.w), al = fract(vJ.w)*1.01, a = atan(vQ.y,vQ.x); float m = 0., ha = 0.;
  #define RING(R,W) smoothstep(W+aa,W-aa*.2,abs(r-R))
  ha = smoothstep(.17,.02,abs(r-.76))*.34;
  if(kind<.5) m = RING(.74,.050)+smoothstep(.74,.2,r)*.08;                 // reachable
  else if(kind<1.5) m = RING(.74,.06)*smoothstep(.30,.36,abs(fract(a/6.2832*8.+uTime*.25)-.5)*1.6)+smoothstep(.74,.3,r)*.08;   // dyno
  else if(kind<2.5){ float p = .80+.05*sin(uTime*5.); m = RING(p,.055)*smoothstep(.12,.17,abs(fract(a/1.5708+.5)-.5))+RING(.52,.03)*.7+smoothstep(.55,.0,r)*.14; } // target
  else if(kind>3.5&&kind<6.5){ vec2 q = kind<4.5?vec2(-vQ.x,vQ.y):kind<5.5?vQ:vec2(vQ.y,vQ.x); float w = fwidth(q.x)*1.2, sx = q.x+abs(q.y)*.75; m = 0.;
    for(int i=0;i<2;i++) m = max(m,smoothstep(.13+w,.13-w*.2,abs(sx-.02-.52*float(i)))*(i==0?.6:1.)); m *= smoothstep(.62+w,.62-w*.2,abs(q.y)); ha = smoothstep(.95,.2,r)*.38; }
  else if(kind>6.5&&kind<7.5){ m = smoothstep(.60+aa,.60-aa,r); ha = smoothstep(1.,.5,r)*.45; }
  else if(kind>7.5){ float n = 8., s = floor(fract((a-1.5708)/-6.2832)*n), t = abs(fract((a-1.5708)/-6.2832*n)-.5); m = RING(.84,.10)*smoothstep(.36,.30,t)*(s<al*n-.05?1.:.22); al = 1.; ha *= .6; }
  else { float f = fract((a+1.5708)/-6.2832), k = al; m = RING(.82,.085)*step(f,k)+RING(.82,.085)*.18; al = 1.; ha = 0.; }                    // dyno charge
  vec3 c = vJ.rgb; o = vec4(c*m*al, clamp(m*.9+ha*(1.-m),0.,1.)*al);
}`;

export const PUFF_VS = HEAD + `
layout(location=0) in vec4 aI; layout(location=1) in vec4 aJ; uniform mat4 uVP; uniform vec3 uRight, uUp; out vec2 vQ; out vec4 vJ; out vec3 vPos;
void main(){ vQ = vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vJ = aJ; float a = aJ.y*6.28, c = cos(a), s = sin(a); vec2 q = mat2(c,s,-s,c)*vQ; vPos = aI.xyz+(uRight*q.x+uUp*q.y)*aI.w; gl_Position = uVP*vec4(vPos,1.); }`;
export const PUFF_FS = HEAD + SKY + `
in vec2 vQ; in vec4 vJ; in vec3 vPos; out vec4 o;                           // x alpha, y seed, z kind (0 chalk, 1 water)
void main(){
  float r = length(vQ); if(r>1.) discard; vec3 lit = uSunCol*.24+uAmb*.62;
  if(vJ.z<.5){ float n = texture(uNoise,vQ*.17+vJ.y*7.).a*.7+texture(uNoise,vQ*.45+vJ.y*3.).r*.3; float a = smoothstep(1.,.05,r+(.5-n)*2.4)*smoothstep(1.,.7,r)*vJ.x; o = vec4(vec3(.96,.95,.92)*lit*a,a); }
  else { float n = texture(uNoise,vQ*.5+vJ.y*9.).b, a = smoothstep(1.,.55,r+(.5-n)*1.1)*vJ.x; vec3 wc = mix(vec3(.50,.84,.85),vec3(1.),smoothstep(.15,.60,n*.7+(1.-r)*.25+vQ.y*.2)); o = vec4(wc*lit*1.25*a,a*.9); }
}`;

export const BRIGHT_FS = HEAD + `
uniform sampler2D uTex; uniform vec2 uTexel; in vec2 vUv; out vec4 o;
void main(){ vec3 c = vec3(0.); for(int i=0;i<4;i++) c += min(texture(uTex,vUv+uTexel*vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)).rgb,vec3(10.)); c *= .25; float l = max(c.r,max(c.g,c.b)); o = vec4(c*smoothstep(1.2,2.8,l),1.); }`;
export const DOWN_FS = HEAD + `
uniform sampler2D uTex; uniform vec2 uTexel; in vec2 vUv; out vec4 o;
void main(){ vec3 c = texture(uTex,vUv).rgb*4.; for(int i=0;i<4;i++) c += texture(uTex,vUv+uTexel*vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)).rgb; o = vec4(c/8.,1.); }`;
export const UP_FS = HEAD + `
uniform sampler2D uTex; uniform vec2 uTexel; in vec2 vUv; out vec4 o;
void main(){ vec3 c = vec3(0.); for(int i=0;i<4;i++){ vec2 d = vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.); c += texture(uTex,vUv+uTexel*d).rgb*2.; c += texture(uTex,vUv+uTexel*2.*(i<2?vec2(d.x,0.):vec2(0.,d.x))).rgb; } o = vec4(c/12.*.92,1.); }`;
export const POST_FS = HEAD + `
uniform sampler2D uTex, uBloom; uniform float uTime, uExposure, uPump, uSlow, uUnder, uRush; in vec2 vUv; out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){
  vec2 uv = vUv, c = uv-.5; float r2 = dot(c,c), j = h1(gl_FragCoord.xy+fract(uTime)); vec3 col;
  if(uUnder>.01) uv += vec2(sin(uv.y*22.+uTime*5.),cos(uv.x*19.+uTime*4.))*.006*uUnder;
  float sp = (uRush+uSlow*.45)*smoothstep(.05,.42,r2);
  if(sp>.01){ col = vec3(0.); for(int i=0;i<8;i++) col += texture(uTex,.5+(uv-.5)*(1.-sp*.045*(float(i)+j)/8.)).rgb; col /= 8.; }
  else { float ab = .0016*r2; col = vec3(texture(uTex,uv+c*ab*2.).r,texture(uTex,uv).g,texture(uTex,uv-c*ab*2.).b); }
  col += texture(uBloom,uv).rgb*.075; col *= 1.-r2*(.55+uSlow*.8);
  col = mix(col, vec3(.02,.42,.46)*(.5+uv.y), uUnder*.75);
  col = aces(col*uExposure); float l = dot(col,vec3(.3,.59,.11)); col = mix(vec3(l),col,1.14-.2*uSlow);
  col = pow(max(col,0.),vec3(1./2.2)); col = mix(col, vec3(.62,.05,.02), uPump*smoothstep(.10,.55,r2)*.75);
  o = vec4(col+(j-.5)*.012,1.);
}`;
