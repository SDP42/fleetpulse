// Faces arrive in screen coordinates with reciprocal camera depth at each corner.
// Interpolating reciprocal depth resolves overlapping body panels and internal parts.
function rasterize(surface,context,faces,width,height){
 if(surface.width!==width||surface.height!==height||!surface.pixels){
  surface.width=width;surface.height=height;surface.pixels=context.createImageData(width,height);
  surface.depth=new Float32Array(width*height);surface.part=new Int16Array(width*height);
 }
 const depth=surface.depth,part=surface.part,rgba=surface.pixels.data;
 depth.fill(-Infinity);part.fill(-1);rgba.fill(0);
 const edge=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
 function triangle(a,b,c,za,zb,zc,rgb,id){
  const area=edge(a,b,c[0],c[1]);if(Math.abs(area)<.01)return;
  const left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),right=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0])));
  const top=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),bottom=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])));
  if(left>right||top>bottom)return;
  const inv=1/area,dxA=(b[1]-c[1])*inv,dxB=(c[1]-a[1])*inv;
  for(let y=top;y<=bottom;y++){
   let u=edge(b,c,left+.5,y+.5)*inv,v=edge(c,a,left+.5,y+.5)*inv;
   for(let x=left;x<=right;x++,u+=dxA,v+=dxB){
    const t=1-u-v;if(u<-.00001||v<-.00001||t<-.00001)continue;
    const z=u*za+v*zb+t*zc,at=y*width+x;if(z<depth[at])continue;
    depth[at]=z;part[at]=id;const pixel=4*at;
    rgba[pixel]=rgb[0];rgba[pixel+1]=rgb[1];rgba[pixel+2]=rgb[2];rgba[pixel+3]=255;
   }
  }
 }
 for(const f of faces){for(let i=2;i<f.xy.length;i++)triangle(f.xy[0],f.xy[i-1],f.xy[i],f.invZ[0],f.invZ[i-1],f.invZ[i],f.rgb,f.id)}
 context.putImageData(surface.pixels,0,0);
}
export {rasterize};
