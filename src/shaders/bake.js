// Baked once per route: tiling rock and noise textures, and a ray-marched panorama of the land around the crag.
import { HEAD, PANO } from './common.js';
const PERIODIC = `
vec2 h2(vec2 p){ p = vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
float pn(vec2 p, vec2 per){
  vec2 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.);
  #define GR(o) dot(h2(mod(i+o,per))*2.-1., f-o)
  return mix(mix(GR(vec2(0,0)),GR(vec2(1,0)),u.x),mix(GR(vec2(0,1)),GR(vec2(1,1)),u.x),u.y);
}
float pf(vec2 p, vec2 per, int oct){ float s = 0., a = .5; for(int i=0;i<oct;i++){ s += a*pn(p,per); p = p*2.; per *= 2.; a *= .5; } return s; }
// Voronoi: x nearest, y distance to the border, zw cell hash.
float pf(vec2 p, float per, int oct){ return pf(p,vec2(per),oct); }
vec4 vor(vec2 p, vec2 per){
  vec2 n = floor(p), f = fract(p), mg, mr, id; float md = 8.;
  for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g = vec2(i,j), o = h2(mod(n+g,per)), r = g+o*.9+.05-f; float d = dot(r,r); if(d<md){ md = d; mr = r; mg = g; id = o; } }
  float b = 8.; for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++){ vec2 g = mg+vec2(i,j), o = h2(mod(n+g,per)), r = g+o*.9+.05-f; if(dot(mr-r,mr-r)>1e-5) b = min(b, dot(.5*(mr+r),normalize(r-mr))); }
  return vec4(sqrt(md), b, id);
}`;
/** rg: normal, b: height, a: cracks and pockets. uKind: 0 granite, 1 limestone, 2 sandstone, 3 alpine granite. */
export const ROCK_FS = HEAD + PERIODIC + `
uniform float uKind; in vec2 vUv; out vec4 o;
vec2 H(vec2 uv){
  vec2 w = vec2(pf(uv*4.,4.,4), pf(uv*4.+17.,4.,4)); float f = pf(uv*5.,5.,7), h, c;
  if(uKind<.5 || uKind>2.5){
    float al = step(2.5,uKind);
    vec4 a = vor(uv*vec2(4.,2.)*(1.+al)+w*.9, vec2(4.,2.)*(1.+al)), b = vor(uv*vec2(12.,7.)+w*1.3, vec2(12.,7.));
    float tilt = dot(a.zw-.5, fract(uv*5.)-.5);
    float br = smoothstep(-.10,.14,pf(uv*4.+9.,4.,3)); c = (1.-smoothstep(.0,.016+.010*al,a.y))*br*(.55+.45*al) + .45*(1.-smoothstep(.0,.04,b.y))*step(.74,b.z)*(1.-br*.5);
    h = f*.75 + (a.z-.5)*(.16+.18*al) + tilt*.12 + (b.w-.5)*.06*(1.+al) - c*.13 + pf(uv*64.,64.,3)*.12;
  } else if(uKind<1.5){
    vec4 a = vor(uv*vec2(8.,5.)+w*1.5, vec2(8.,5.)), b = vor(uv*vec2(26.,19.)+w*1.8, vec2(26.,19.));
    float pk = smoothstep(.36,.10,a.x)*step(.70,a.z), sm = smoothstep(.40,.10,b.x)*step(.76,b.w);
    c = clamp(pk*.95+sm*.55,0.,1.); float rib = abs(pf(vec2(uv.x*14.,uv.y*2.)+w,vec2(14.,2.),3));
    h = f*.85 - pk*.34 - sm*.13 - rib*.28 + pf(uv*48.,48.,3)*.12;
  } else {
    vec4 a = vor(uv*11.+w*.6, vec2(11.)), b = vor(uv*3.+w*.8,vec2(3.));
    c = (1.-smoothstep(.0,.10,a.y))*.40*smoothstep(-.06,.18,pf(uv*3.+5.,3.,3)) + (1.-smoothstep(.0,.022,b.y))*step(.7,b.z)*.6;
    h = f*.42 + smoothstep(.0,.35,a.y)*.09 - c*.16 + pf(uv*70.,70.,2)*.07;
  }
  return vec2(h, c);
}
void main(){
  const float e = 1./1024.; vec2 a = H(vUv), b = H(vUv+vec2(e,0.)), c = H(vUv+vec2(0.,e));
  vec2 g = -vec2(b.x-a.x, c.x-a.x)/e*.055;
  o = vec4(clamp(g*.5+.5,0.,1.), clamp(a.x+.5,0.,1.), clamp(a.y,0.,1.));
}`;
/** r: fbm, g: ridges, b: cells, a: soft billows. */
export const NOISE_FS = HEAD + PERIODIC + `
in vec2 vUv; out vec4 o;
void main(){ float a = pf(vUv*6.,6.,6), r = 1.-abs(pf(vUv*5.+3.,5.,6))*3.; vec4 v = vor(vUv*16.+a,vec2(16.));
  o = vec4(a+.5, clamp(r,0.,1.), v.y*1.6, clamp(pf(vUv*4.+11.,4.,7)*1.25+.5,0.,1.)); }`;

export const PANO_FS = HEAD + PANO + `
uniform float uRoute, uSteps; uniform vec3 uSun, uSunCol, uAmb, uZen, uHor, uGlow; in vec2 vUv; out vec4 o;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
const mat2 M = mat2(.8,.6,-.6,.8);
float fbm(vec2 p, int n){ float s = 0., a = .5; for(int i=0;i<n;i++){ s += a*vn(p); p = M*p*2.03+7.1; a *= .5; } return s; }
float rdg(vec2 p, int n){ float s = 0., a = .5, w = 1.; for(int i=0;i<n;i++){ float r = 1.-abs(vn(p)*2.-1.); r *= r; s += a*r*w; w = clamp(r*1.6,0.,1.); p = M*p*2.07+3.3; a *= .5; } return s; }
const vec2 AX = vec2(-.87,-.493), PX = vec2(.493,-.87);                      // down-valley axis and across it
float yosemite(vec2 p, int n){
  float s = dot(p,AX), l = dot(p,PX)+430.; l += 230.*sin(s*.00062+.4)-90.;
  float side = l>0. ? 1. : 0., w = 640.+(fbm(vec2(s*.0016,side*9.),3)-.5)*620.-min(abs(s),900.)*.08, a = abs(l);
  w += side*1700.*smoothstep(-500.,150.,s); float but = (fbm(vec2(s*.0042,side*5.+a*.0004),4)-.5)*330.;                  // buttresses
  float cl = smoothstep(w,w+210.,a+but), rim = 640.+520.*fbm(p*.00055+side*3.,4)+a*.08;
  float h = -730.+38.*fbm(p*.004,n)+a*a*.00012 + smoothstep(w-330.,w+60.,a+but*.6)*170. + cl*rim;
  vec2 q = vec2(s-5600., l-2300.); float d = length(q/vec2(820.,620.));         // Half Dome, sheer on one side
  float dome = 1250.*sqrt(max(1.-d*d,0.))*smoothstep(-330.,-250.,q.y); h = max(h, -620.+dome*1.12);
  h += smoothstep(5200.,14000.,s)*(500.+700.*rdg(p*.00022,4));
  return h + (n>4 ? 22.*(fbm(p*.02,3)-.5) : 0.);
}
float spire(vec2 p, vec2 c, float r, float H){ vec2 q = p-c; q += 90.*(vec2(vn(p*.008),vn(p*.008+9.))-.5); float d = max(abs(q.x)*.92+abs(q.y)*.35, abs(q.y)*.9+abs(q.x)*.22)/r; return H*(1.-pow(clamp(d,0.,1.),.62)); }
float fitz(vec2 p, int n){
  float s = dot(p,AX), l = dot(p,PX), d = length(p);
  float h = -640.+smoothstep(500.,3000.,d)*380.*rdg(p*.0007,n)+smoothstep(3500.,11000.,d)*(300.+1050.*rdg(p*.00030+2.,n))+(fbm(p*.003,4)-.5)*70.;
  vec2 q = vec2(s,l); float k = -520.;
  k = max(k, -520.+spire(q,vec2(2900.,-180.),900.,1560.)); k = max(k, -520.+spire(q,vec2(2500.,520.),620.,1130.));
  k = max(k, -520.+spire(q,vec2(3300.,-980.),700.,1290.)); k = max(k, -520.+spire(q,vec2(3600.,1240.),760.,1220.)); k = max(k, -520.+spire(q,vec2(2350.,-1500.),560.,880.)); k = max(k, -520.+spire(q,vec2(2300.,1050.),380.,820.));
  return max(h, k+(rdg(p*.006,4)-.5)*110.);
}
float coast(vec2 p, int n){
  float s = dot(p,AX), l = dot(p,PX), c = 900.+700.*fbm(vec2(s*.0007,2.),4)+s*.10;   // headlands to the left of the view, open sea beyond
  float m = smoothstep(0.,420.,l-c+420.*(fbm(p*.0014,4)-.5)), hd = smoothstep(1100.,600.,length((p-(AX*3600.+PX*420.))/vec2(1.,.8)))*.8;
  float far = smoothstep(6500.,9000.,s)*smoothstep(-2500.,1500.,l)*.9;
  m = max(max(m,hd),far); return -30.+m*(90.+300.*fbm(p*.0011,n)+260.*rdg(p*.0006,4)*m);
}
float map(vec2 p, int n){ return uRoute<.5 ? yosemite(p,n) : uRoute<1.5 ? coast(p,n) : fitz(p,n); }
vec3 sky(vec3 d){ float h = max(d.y,0.), s = max(dot(d,uSun),0.); vec3 c = mix(uHor,uZen,1.-exp(-h*3.4)); return c+uGlow*(pow(s,4.)*.22+pow(s,36.)*.42)*(1.-.4*h); }
vec2 crowns(vec2 p){ vec2 n = floor(p), f = fract(p); float b = .0, h = 0.; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g = vec2(i,j), o = g+.5+.6*(vec2(hash(n+g),hash(n+g+31.7))-.5)-f; float r = .40+.28*hash(n+g+7.), k = max(1.-dot(o,o)/(r*r),0.); if(k>h){ h = k; b = clamp(.55-dot(o/r,normalize(uSun.xz))*.55,0.,1.)*sqrt(k)+.15; } } return vec2(b,h); }
void main(){
  float az = (vUv.x-.5)*6.2831853, el = mix(EL0,EL1,vUv.y), ce = cos(el); vec3 d = vec3(cos(az)*ce, sin(el), sin(az)*ce);
  vec3 haze = mix(sky(normalize(vec3(d.x,.06,d.z))),uHor,.45);
  if(uRoute>1.5 && uRoute<2.5){                                               // forest: layered trunks and crowns fading into green light
    vec3 c = mix(vec3(.40,.50,.16),haze,.30); float a = 0.;
    for(int i=0;i<6;i++){
      float k = float(i), f = 34.+k*-4.6, x = az/6.2831853*f*6., id = floor(x), r = hash(vec2(id,k)), top = .52-.035*k+.0*r;
      top = (.13+.055*(5.-k)*.4+.06*k)*(.75+.5*fbm(vec2(az*(7.+k*1.5),k*7.),5)); 
      float crown = smoothstep(top+.02,top-.03, el+.055*(fbm(vec2(az*60.,el*60.)+k*5.,4)-.5)*2.);
      float gap = smoothstep(.42,.60,fbm(vec2(az*34.+k*9.,el*42.),5)+(el-.10)*(-.4)+.05*k);
      float u = fract(x)-.3-.4*hash(vec2(id,k+3.)), tw = (.05+.07*r)*(1.+.2*k), trunk = smoothstep(tw,tw*.6,abs(u+.04*sin(el*9.+r*6.)))*step(.45,r);
      float base = -.02-.012*k*k*.5, on = max(crown*gap*smoothstep(base+.07,base+.17,el), trunk*crown)*smoothstep(base-.01,base+.01,el);
      vec3 leaf = mix(vec3(.10,.17,.045),vec3(.30,.36,.10),fbm(vec2(az*80.,el*80.),4))*(.55+1.7*pow(max(dot(d,uSun)*.5+.5,0.),2.));
      vec3 cc = mix(leaf, vec3(.20,.135,.085), trunk*(1.-gap*.6)); cc = mix(cc*(uSunCol*.17+uAmb*.35), haze*vec3(.50,.62,.28), (5.-k)*.085);
      c = mix(c,cc,on); a = max(a,on);
    }
    float g = smoothstep(.0,-.05,el), dist = 2.2/max(-sin(el),.004); vec2 q = d.xz*dist;
    vec3 fl = mix(vec3(.20,.13,.06),vec3(.13,.19,.05),smoothstep(.42,.62,fbm(q*.16,4)))*(.5+fbm(q*1.3,4))*(uSunCol*.40*smoothstep(.40,.62,fbm(q*.10+3.,4))+uAmb*.45);
    c = mix(c, mix(haze*vec3(.62,.70,.46),fl,exp(-dist/110.)), g); a = max(a,max(g,smoothstep(.10,.02,el)));
    o = vec4(c*a,a); return;
  }
  vec3 ro = uRoute<.5 ? vec3(0.) : uRoute<1.5 ? vec3(0.,26.,0.) : vec3(0.);
  float t = uRoute<1.5&&uRoute>.5 ? 120. : 60., tm = uRoute<1.5&&uRoute>.5 ? 11000. : 17000., pt = t; bool hit = false; int N = int(uSteps);
  for(int i=0;i<N;i++){ vec3 p = ro+d*t; float g = p.y-map(p.xz,4); if(g<t*.0006){ hit = true; break; } if(t>tm||(p.y>1500.&&d.y>0.)) break; pt = t; t += clamp(g*.42, 4.+t*.0045, 420.); }
  if(!hit){ if(uRoute<.5||uRoute>1.5){ float b = smoothstep(.01,-.02,d.y); o = vec4(haze*b,b); } else o = vec4(0.); return; }
  for(int i=0;i<7;i++){ float m = (pt+t)*.5; vec3 p = ro+d*m; if(p.y<map(p.xz,4)) t = m; else pt = m; }
  vec3 p = ro+d*t; float e = max(t*.0016,1.2);
  if(uRoute>.5&&uRoute<1.5&&p.y<.6){ o = vec4(0.); return; }
  vec3 n = normalize(vec3(map(p.xz-vec2(e,0.),7)-map(p.xz+vec2(e,0.),7), 2.*e, map(p.xz-vec2(0.,e),7)-map(p.xz+vec2(0.,e),7)));
  float sh = 1.; { float s = 20.+t*.004; for(int i=0;i<22;i++){ vec3 q = p+uSun*s; float g = q.y-map(q.xz,3); sh = min(sh, 7.*g/s+.12); if(sh<.02||s>3200.) break; s += clamp(g*.8,18.,260.); } sh = smoothstep(0.,1.,clamp(sh,0.,1.)); }
  vec3 c; float st = n.y;
  float str = fbm(vec2(dot(p.xz,vec2(.8,.6))*.035, p.y*.0045),5), gr = fbm(p.xz*.05+p.y*.05,4);
  if(uRoute<.5){
    c = mix(vec3(.60,.49,.35),vec3(.24,.215,.20),smoothstep(.38,.62,str))*(.75+.5*gr);
    float ca = fbm(p.xz*.045,3), tr = fbm(p.xz*.16,3);
    vec2 cw = crowns(p.xz/13.); vec3 fo = mix(vec3(.030,.062,.022),vec3(.115,.150,.040),hash(floor(p.xz/13.))*.6+ca*.4)*mix(.30,2.3,cw.x)*(.5+1.0*ca), me = mix(vec3(.30,.34,.10),vec3(.40,.36,.15),ca);
    float s = dot(p.xz,AX), l = dot(p.xz,PX)+430.+230.*sin(s*.00062+.4)-90.;
    float fl = smoothstep(-640.,-690.,p.y), md = fl*smoothstep(.53,.58,fbm(p.xz*.0040+4.,5)); fo = mix(fo,me*.75,md*(1.-smoothstep(.25,.5,cw.y)*step(.80,hash(floor(p.xz/13.)+3.))));
    float rv = abs(l-60.*sin(s*.004)-110.*sin(s*.0017+1.)); fo = mix(fo,vec3(.62,.58,.42),fl*smoothstep(30.,20.,rv)); fo = mix(fo,vec3(.10,.24,.27)+sky(reflect(d,vec3(0,1,0)))*.35,fl*smoothstep(19.,15.,rv));
    c = mix(c, fo, smoothstep(.52,.74,st+(tr-.5)*.35)*smoothstep(900.,300.,p.y)); c = mix(c, vec3(.85,.88,.92), smoothstep(.62,.8,st)*smoothstep(900.,1250.,p.y));
  } else if(uRoute<1.5){
    c = mix(vec3(.66,.50,.30),vec3(.50,.45,.38),str); vec3 pine = mix(vec3(.05,.095,.035),vec3(.20,.21,.09),fbm(p.xz*.03,4));
    c = mix(c, pine, smoothstep(.62,.82,st+(gr-.5)*.4)*smoothstep(8.,40.,p.y)); c = mix(c, vec3(.92,.86,.74), smoothstep(.985,.995,hash(floor(p.xz/26.)))*step(.7,st)*step(p.y,120.)*step(12.,p.y));
  } else {
    c = mix(vec3(.60,.38,.23),vec3(.30,.27,.27),smoothstep(.35,.68,str+smoothstep(200.,-300.,p.y)*.4))*(.7+.6*gr);
    float sn = smoothstep(.40,.62,st+(gr-.5)*.4); vec3 ice = mix(vec3(.90,.94,1.),vec3(.45,.68,.85),smoothstep(.56,.72,rdg(p.xz*.012,4))*smoothstep(-300.,-560.,p.y));
    c = mix(c, ice, sn);
  }
  float dl = max(dot(n,uSun),0.); vec3 col = c*(uSunCol*dl*sh+uAmb*(.55+.45*n.y)+uSunCol*.05);
  float hz = 1.-exp(-pow(t/(uRoute<.5 ? 13500. : uRoute<1.5 ? 6200. : 9500.),1.1)); hz = max(hz, (uRoute<1.5 ? 0. : .22*smoothstep(-300.,-750.,p.y)*smoothstep(200.,2600.,t)));
  o = vec4(mix(col,haze,hz),1.);
}`;
