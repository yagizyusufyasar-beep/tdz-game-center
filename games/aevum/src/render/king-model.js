import * as THREE from 'three';

// The pattern is drawn in thousandths of the standing height, in bind pose.
// Each joint owns a single triangle list. Keep seam colours independent.
export function makeKing(color = 0x348783) {
  const root = new THREE.Group(), P = {};
  const {sin, cos, PI} = Math;
  let seed = 1307;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const cloth = new THREE.MeshStandardMaterial({
    vertexColors:true, side:THREE.DoubleSide, roughness:.86, flatShading:true,
    map:patina(rand)
  });
  let origin, positions, colors, uv, joint;
  function begin(name,x,y,z,parent=root) {
    joint = P[name] = new THREE.Group();
    parent.add(joint);
    origin = [x,y,z];
    joint.position.set(x,y-(parent===root ? 0 : 540),z).divideScalar(1000);
    positions=[]; colors=[]; uv=[];
  }
  function finish() {
    const g = new THREE.BufferGeometry();
    for (const [key,data,size] of [['position',positions,3],['color',colors,3],['uv',uv,2]])
      g.setAttribute(key,new THREE.Float32BufferAttribute(data,size));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g,cloth);
    mesh.castShadow = mesh.receiveShadow = true;
    joint.add(mesh);
  }
  const paint = new THREE.Color();
  function tri(a,b,c,tint,k=1) {
    paint.set(tint).multiplyScalar(k*(.91+.18*rand()));
    for(const [x,y,z] of [a,b,c]) {
      positions.push((x-origin[0])/1000,(y-origin[1])/1000,(z-origin[2])/1000);
      // Dust catches on the toes, the lower folds and the pouch corners.
      const dust = y<46 ? .19 : y>=195 && y<241 && z < -55 ? .22 :
        y>=360 && y<390 && Math.abs(x)>47 ? .13 : y===484 ? .11 : 0;
      const fade=dust*(.62+.38*sin(x*.37+z*.18));
      colors.push(paint.r+fade*.38,paint.g+fade*.24,paint.b+fade*.12);
      uv.push((x+.62*z)/115,(y-.31*z)/115);
    }
  }
  function quad(a,b,c,d,t,k) {
    tri(a,b,c,t,k); tri(a,c,d,t,k);
  }
  // Section: elevation, centre x/z, half width/depth, optional slopes.
  function section([y,x,z,w,d,dx=0,dz=0],n) {
    return Array.from({length:n},(_,i)=>{
      const a=i*2*PI/n;
      return [x+w*sin(a),y+dx*sin(a)+dz*cos(a),z+d*cos(a)];
    });
  }
  function join(a,b,t,k=1) {
    a.forEach((v,i)=>{
      const j=(i+1)%a.length;
      quad(v,a[j],b[j],b[i],t,k);
    });
  }
  function solid(t,n,...rows) {
    const rings=rows.map(r=>section(r,n));
    rings.forEach((r,i)=>{
      if(i) join(rings[i-1],r,t);
      if(!i || i===rings.length-1)
        for(let j=2;j<n;j++) tri(r[0],r[j-1],r[j],t);
    });
  }
  // Chiselled ridge running from the base to the tip of a lock or ornament.
  function ridge(t,a,b,c,h) {
    tri(a,b,h,t,.77); tri(b,c,h,t,1.12); tri(c,a,h,t);
  }
  const gold=0xda9945, shine=0xffda84, bronze=0x85502b, hide=0x59342a,
    seam=0x271a1a, edge=0x996047, linen=0xc9aa81, wool=0x344047,
    red=0x8a2630, wine=0x501923, skin=0xe79870, shade=0xa85540,
    hair=0x322326, grey=0x68514a;
  function jewel(x,y,z,w,h,t) {
    const a=[x-w,y,z], b=[x,y+h,z], c=[x+w,y,z], d=[x,y-h,z], f=[x,y,z+w*.45];
    tri(a,b,f,t,1.35); tri(b,c,f,t); tri(c,d,f,t,.68); tri(d,a,f,t,.88);
  }

  for(const s of [-1,1]) {
    const x=65*s;
    begin(s>0?'legL':'legR',s*56,540,0);
    // Breeches taper into the knee, then gather above the boot.
    solid(0x393138,10,[165,x,-7,32,31],[210,x,-7,44,43,-6*s],
      [231,x,-3,38,36,7*s],[263,x,5,37,40],[282,x,5,40,43,-5*s],
      [301,x,2,43,40,6*s],[342,x,0,47,49],[445,57*s,-3,55,61],[542,54*s,0,52,65]);
    solid(seam,10,[240,x,2,39,41],[254,x,3,40,43]);
    solid(hide,10,[285,x,4,43,44,5*s],[303,x,3,45,43,5*s]);
    ridge(0x523936,[x-31,286,38],[x,233,49],[x+31,286,38],[x,283,60]);
    // A separate welt, squared toe, instep and boot shaft.
    const shoe=(y,w,front,heel)=>[
      [-.73,front-6],[0,front],[.79,front-6],[1,front*.68],[.84,8],
      [.8,heel+6],[.5,heel],[-.57,heel],[-.86,heel+7],[-.85,6],[-1,front*.6]
    ].map(([u,z])=>[x+w*u+s*z*.11,y,z]);
    const sole=shoe(0,39,107,-49), rim=shoe(12,40,108,-50), toe=shoe(30,38,102,-48);
    join(sole,rim,seam); join(rim,toe,hide);
    for(let i=2;i<sole.length;i++) tri(sole[0],sole[i-1],sole[i],seam);
    const arch=shoe(44,36,89,-44).map(([u,y,z])=>[u,y-Math.max(0,z-40)*.2,z]);
    join(toe,arch,edge); join(arch,shoe(71,34,38,-43),hide);
    solid(0x452929,10,[46,x,0,31,34],[77,x,-4,32,37],[92,x,-5,35,36,4*s],
      [111,x,-6,32,36],[166,x,-7,39,42],[192,x,-7,41,42]);
    for(const y of [87,137]) {
      const w=y===87?36:39;
      solid(seam,10,[y,x,-5,w,w+3,6*s],[y+14,x,-5,w+1,w+4,6*s]);
      jewel(x+17*s,y+10,w-3,7,8,gold);
    }
    solid(0x917052,10,[164,x,-7,40,43],[175,x,-7,47,48,5*s],[197,x,-6,49,50,5*s]);
    solid(linen,10,[192,x,-6,50,51,5*s],[200,x,-6,49,50,5*s]);
    finish();

    begin(s>0?'armL':'armR',s*124,784,0,P.torso);
    solid(wool,9,[586,161*s,4,33,34],[621,157*s,-4,37,40,4*s],
      [643,155*s,-7,32,36],[656,154*s,-6,39,39,-7*s],
      [711,144*s,-1,43,45],[763,129*s,1,47,51],[802,119*s,0,38,40]);
    solid(hide,9,[675,150*s,-4,44,44,7*s],[707,145*s,-1,46,48,7*s]);
    solid(bronze,9,[677,150*s,-4,45,45,7*s],[684,149*s,-3,46,46,7*s]);
    solid(skin,8,[488,175*s,32,21,20],[550,169*s,18,26,27],[613,160*s,0,35,35]);
    for(let i=0;i<5;i++) {
      const y=515+i*19, u=s*(174-i*3), z=26-i*6, w=27+i*2.6;
      solid([linen,0x967554,0xb49471,linen,0xa7805e][i],8,
        [y,u,z,w,w,(i%2?5:1)*s,4],[y+26,u-2*s,z-6,w+4,w+5,(i%2?5:1)*s,4]);
    }
    for(const [y,u,z,w] of [[504,175,30,27],[609,159,-2,42]]) {
      solid(hide,9,[y,u*s,z,w,w],[y+16,u*s,z-4,w+1,w+1]);
      solid(gold,9,[y+4,u*s,z,w+1,w+1],[y+9,u*s,z-1,w+2,w+2]);
    }
    // Palms face inwards. Stagger the knuckles and curl each fingertip.
    solid(skin,8,[451,179*s,39,15,23],[474,180*s,39,17,26],[500,175*s,32,18,18]);
    for(let i=0;i<4;i++) {
      const z=22+11*i, y=[418,410,407,413][i];
      solid(skin,5,[y,164*s,z+5,4,4],[y+11,175*s,z+2,6,5],
        [439,182*s,z,7,6],[461,181*s,z,7,6]);
    }
    solid(skin,6,[440,155*s,72,5,6],[452,159*s,71,8,8],
      [471,166*s,61,10,10],[483,173*s,49,10,10]);
    finish();
  }
  begin('torso',0,540,0);
  solid(skin,12,[768,0,0,71,57],[826,0,0,45,43],[893,0,3,39,40]);
  solid(wool,14,[526,0,0,109,77],[602,0,0,91,68],[650,0,0,100,72],
    [728,0,3,127,86],[779,0,0,139,76],[805,0,0,112,62],[832,0,0,49,46]);
  // Gored tunic and woven centre panel.
  function skirt(y,w,d,ripple) {
    return section([y,0,0,w,d],24).map(([x,h,z],i)=>{
      const f=i%2 ? .96 : 1;
      return [x*f,h+ripple*sin(i*4),z*f];
    });
  }
  join(skirt(365,151,103,8),skirt(378,150,103,8),bronze);
  join(skirt(378,150,103,8),skirt(558,105,78,0),wool);
  const bib=[[-41,551,83],[41,551,83],[47,371,107],[0,326,116],[-47,371,107]];
  for(let i=0;i<5;i++) tri(bib[i],bib[(i+1)%5],[0,466,101],color);
  for(const s of [-1,1]) {
    quad([s*40,550,85],[s*35,550,86],[s*41,374,110],[s*47,371,109],gold);
    quad([s*47,371,109],[s*41,374,110],[0,335,118],[0,326,118],gold);
    quad([s*55,816,55],[s*73,806,58],[0,683,89],[0,710,91],hide);
  }
  jewel(0,406,109,24,45,gold); jewel(0,406,114,15,31,wine);
  // Cross-body baldric.
  const strap=[[-108,791,60],[-64,742,84],[-18,689,89],[31,638,80],[74,578,53]];
  for(let i=1;i<strap.length;i++) {
    const offset=([x,y,z],d)=>[x+d,y+d,z+2-d*x*.009];
    const a=strap[i-1], b=strap[i];
    for(const [l,r,t] of [[-13,-10,edge],[-10,10,hide],[10,12,edge]])
      quad(offset(a,l),offset(b,l),offset(b,r),offset(a,r),t);
  }
  jewel(-18,690,94,22,22,gold); jewel(-18,690,97,14,14,hide);
  solid(seam,14,[539,0,0,114,84,-5],[563,0,0,110,83,-5],[589,0,0,104,79,-5]);
  solid(hide,14,[548,0,0,114,86,-5],[584,0,0,109,83,-5]);
  jewel(0,566,88,34,29,gold); jewel(0,566,96,20,18,bronze);
  jewel(0,566,101,11,11,shine);
  solid(0x75402b,8,[471,94,74,33,22],[484,94,75,42,28],[539,93,67,39,25],[557,89,63,34,23]);
  solid(edge,8,[511,95,82,43,26,-5],[545,91,71,41,29,-5],[555,89,63,39,26,-5]);
  jewel(96,515,110,8,9,gold);

  // Pleats deepen and spread from the shoulder blades to the torn hem.
  function cape(y,w,z,depth,fold,rag) {
    return Array.from({length:27},(_,i)=>{
      const u=(i-13)/13;
      return [w*u,y+rag*(sin(i*32)+.4*cos(i*7)+3*u*u),z+depth*u*u+fold*(i%2)+5*sin(i*3.7)];
    });
  }
  const drape=[cape(205,185,-156,60,23,10),cape(217,184,-155,60,23,10),
    cape(225,183,-154,60,23,10),cape(486,152,-130,58,19,3),
    cape(722,155,-105,60,13,1),cape(802,133,-76,60,7,0)];
  const capeFrom=positions.length/3;   // (king-rig.js: the cloak's vertices get their own bones)
  for(let j=1;j<drape.length;j++) for(let i=0;i<26;i++) {
    const a=drape[j-1], b=drape[j];
    quad(a[i],a[i+1],b[i+1],b[i],j===2||i===0||i===25?bronze:j===1?wine:red,i%2?.72:1);
  }
  // Inlaid zigzag follows the actual ridges, including the uneven hem.
  for(let i=1;i<25;i++) {
    const stitch=(j,h)=>{
      const a=drape[2][j], b=drape[3][j];
      return a.map((v,k)=>v+(b[k]-v)*h/260-(k===2?1:0));
    };
    const l=i%2?9:32, r=41-l;
    quad(stitch(i,l),stitch(i+1,r),stitch(i+1,r+5),stitch(i,l+5),0xad6840);
    tri(stitch(i,57),stitch(i+1,57),stitch(i,l+13),wine);
  }
  const capeTo=positions.length/3;
  // High folded collar under a mantle of overlapping guard hairs.
  solid(wine,14,[758,0,0,93,75,0,-31],[792,0,0,87,78,0,-25],
    [824,0,0,78,73,0,-20],[859,0,0,68,63,0,-17]);
  solid(red,14,[789,0,0,92,81,11,-32],[811,0,0,89,80,11,-30]);
  solid(0x604634,20,[753,0,-5,153,86,0,-16],[790,0,-5,159,87],
    [820,0,-6,113,71],[842,0,-8,72,67]);
  for(let row=0;row<3;row++) for(let i=0;i<36;i++) {
    const a=(i+row*.47)*PI/18, u=sin(a), v=cos(a);
    const point=(da,y,d)=>[(165-32*row+d)*sin(a+da),y-9*v*v-3*v,(103-12*row+d)*cos(a+da)-6];
    const y=788+row*26+rand()*9;
    const t=[0x705342,0x99765a,0xbd9872,0xe0c59b][row+Math.floor(rand()*2)];
    ridge(t,point(-.14,y,4),point(.09*u+rand()*.13-.065,y-42-rand()*28,30),
      point(.14,y,4),point(0,y-17,29));
  }
  for(const s of [-1,1]) {
    jewel(97*s,746,119,28,32,gold);
    jewel(97*s,746,126,18,22,bronze);
    jewel(97*s,746,132,12,15,color);
  }
  finish();
  joint.children[joint.children.length-1].userData.cape=[capeFrom,capeTo];
  begin('head',0,855,0,P.torso);
  // Sculpt each side of the face through the chin, cheek, orbit and temple.
  const planes=[
    [863,19,51,50,43,27],[876,38,58,56,48,24],[893,44,61,56,49,19],
    [907,49,60,58,54,16],[915,50,59,57,51,14],[924,49,60,53,49,12],
    [934,50,65,64,56,11],[949,51,59,58,52,9],[971,46,46,44,39,5],
    [990,30,22,21,17,0]
  ];
  solid(hair,14,[836,0,-28,52,46],[896,0,-16,56,53],[953,0,-9,55,57],
    [980,0,-7,47,47],[996,0,-5,26,29],[1000,0,-5,10,10]);
  for(const s of [-1,1]) {
    const p=(x,y,z)=>[s*x,y,z];
    let prev;
    for(const [y,w,m,a,b,c] of planes) {
      const r=[p(0,y,m),p(w*.35,y,a),p(w*.73,y,b),p(w,y,c),p(w*.85,y,-18)];
      if(prev) for(let i=0;i<4;i++)
        quad(prev[i],prev[i+1],r[i+1],r[i],y===924||y===934?shade:skin,[1,.94,.77,.68][i]);
      prev=r;
    }
    solid(skin,7,[893,49*s,5,6,6],[912,54*s,6,9,10],[926,52*s,4,8,7]);
    tri(p(52,902,15),p(60,917,14),p(51,919,15),shade);
    jewel(s*54,894,14,4,9,gold);
    // Lower lid, sclera, dark iris, upper lid and heavy brow.
    ridge(shade,p(8,919,60),p(22,910,59),p(36,924,54),p(22,917,61));
    quad(p(10,922,61),p(23,925,61),p(34,924,55),p(21,918,61),0xe2c8a7);
    jewel(s*21,922,62,4,4,0x271a17);
    tri(p(10,922,62),p(22,927,63),p(35,925,56),seam);
    quad(p(5,928,66),p(7,935,68),p(30,940,64),p(35,934,62),hair);
    tri(p(30,940,61),p(42,932,49),p(32,934,61),hair);
    // Nasal bridge, tip and alae.
    quad(p(0,934,66),p(7,928,63),p(9,904,68),p(0,903,81),skin);
    tri(p(9,904,68),p(14,901,62),p(5,899,67),shade);
    tri(p(0,903,81),p(9,904,68),p(0,897,69),shade);
    tri(p(4,899,69),p(11,901,68),p(8,898,65),seam);
    // Swept sideburns and rough beard.
    ridge(hair,p(43,952,39),p(45,886,35),p(55,944,9),p(53,915,31));
    for(let j=0;j<5;j++) {
      const x=6+j*9, z=70-j*j*1.65, y=884+j*j*1.65;
      ridge(j===3?grey:hair,p(x-7,y,z),p(x*.74,826+j*7+rand()*9,z+2),
        p(x+6,y+4,z-5),p(x,y-12,z+5));
    }
    quad(p(0,894,67),p(19,889,63),p(13,884,66),p(0,883,70),0x9d5143);
    tri(p(0,889,71),p(17,887,67),p(0,887,72),seam);
    ridge(0x412b26,p(0,897,73),p(28,878,62),p(15,896,66),p(9,892,79));
  }
  solid(hair,12,[829,0,49,11,15],[849,0,39,30,25],[874,0,23,44,41],[885,0,19,43,41]);
  for(let i=0;i<13;i++) {
    const a=1.35+i*.3;
    const lock=(u,y,r)=>[r*sin(a+u),y,r*cos(a+u)-11];
    ridge(i%4?hair:grey,lock(-.23,955,56),lock(.15,825+rand()*43,72),
      lock(.23,953,56),lock(0,900,68));
  }
  solid(bronze,16,[944,0,-3,63,74,0,-3],[967,0,-3,62,72]);
  for(const y of [944,962]) solid(gold,16,[y,0,-3,64,76],[y+5,0,-3,64,76]);
  for(let i=0;i<16;i++) {
    const a=i*PI/8;
    const tine=(da,y,r)=>[(63+r)*sin(a+da),y,(75+r)*cos(a+da)-3];
    ridge(i%2?bronze:gold,tine(-.19,953,1),tine(0,i===0?1009:i%2?975:993,4),
      tine(.19,953,1),tine(0,965,9));
  }
  jewel(0,964,82,10,17,shine); jewel(0,964,85,7,12,color);
  finish();
  return {root,P};
}

// Wrap a field of dye variation, fibres and little worn-through flecks.
function patina(random) {
  const n=256, data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const u=x*Math.PI/128, v=y*Math.PI/128;
    const cloud=Math.sin(5*u+Math.sin(v*9)+Math.sin(13*u))*Math.cos(7*v+Math.sin(12*u));
    const grit=random();
    const value=Math.max(95,Math.min(255,216+43*cloud+80*(grit-.5)-(grit<.045?73:0)));
    data.set([value,value,value,255],4*(y*n+x));
  }
  // Ragged clusters of faded and darkened fibres.
  for(let i=0;i<120;i++) {
    const x=random()*n, y=random()*n, radius=2+random()*9;
    for(let j=0;j<radius*radius*2;j++) {
      const a=random()*Math.PI*2, r=random()*radius;
      const ix=Math.floor(x+r*Math.cos(a))&255, iy=Math.floor(y+r*Math.sin(a))&255;
      const idx=4*(iy*n+ix);
      const v=i%3 ? 85+random()*65 : 255;
      data[idx]=data[idx+1]=data[idx+2]=v;
    }
  }
  // Broken diagonal scratches and patches of abraded dye.
  for(let i=0;i<410;i++) {
    let x=random()*n, y=random()*n;
    const dy=random()*2-1, len=2+random()**4*36;
    for(let j=0;j<len;j++,x++,y+=dy) {
      const idx=4*((Math.floor(y)&255)*n+(Math.floor(x)&255));
      if(random()<.3) continue;
      const v=i%3 ? 255 : 112;
      data[idx]=data[idx+1]=data[idx+2]=v;
    }
  }
  const tex=new THREE.DataTexture(data,n,n);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.generateMipmaps=true;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}
