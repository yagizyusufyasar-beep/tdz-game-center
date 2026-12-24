import{HalfFloatType as he,NoBlending as ce,Timer as me,Vector2 as Z,WebGLRenderTarget as de}from"three";var S={name:"CopyShader",uniforms:{tDiffuse:{value:null},opacity:{value:1}},vertexShader:`

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		uniform float opacity;

		uniform sampler2D tDiffuse;

		varying vec2 vUv;

		void main() {

			vec4 texel = texture2D( tDiffuse, vUv );
			gl_FragColor = opacity * texel;


		}`};import{ShaderMaterial as K,UniformsUtils as fe}from"three";import{BufferGeometry as oe,Float32BufferAttribute as Y,OrthographicCamera as ne,Mesh as ae}from"three";var v=class{constructor(){this.isPass=!0,this.enabled=!0,this.needsSwap=!0,this.clear=!1,this.renderToScreen=!1}setSize(){}render(){console.error("THREE.Pass: .render() must be implemented in derived pass.")}dispose(){}},le=new ne(-1,1,1,-1,0,1),D=class extends oe{constructor(){super(),this.setAttribute("position",new Y([-1,3,0,-1,-1,0,3,-1,0],3)),this.setAttribute("uv",new Y([0,2,0,0,2,0],2))}},ue=new D,M=class{constructor(e){this._mesh=new ae(ue,e)}dispose(){this._mesh.geometry.dispose()}render(e){e.render(this._mesh,le)}get material(){return this._mesh.material}set material(e){this._mesh.material=e}};var y=class extends v{constructor(e,r="tDiffuse"){super(),this.textureID=r,this.uniforms=null,this.material=null,e instanceof K?(this.uniforms=e.uniforms,this.material=e):e&&(this.uniforms=fe.clone(e.uniforms),this.material=new K({name:e.name!==void 0?e.name:"unspecified",defines:Object.assign({},e.defines),uniforms:this.uniforms,vertexShader:e.vertexShader,fragmentShader:e.fragmentShader})),this._fsQuad=new M(this.material)}render(e,r,o){this.uniforms[this.textureID]&&(this.uniforms[this.textureID].value=o.texture),this._fsQuad.material=this.material,this.renderToScreen?(e.setRenderTarget(null),this._fsQuad.render(e)):(e.setRenderTarget(r),this.clear&&e.clear(e.autoClearColor,e.autoClearDepth,e.autoClearStencil),this._fsQuad.render(e))}dispose(){this.material.dispose(),this._fsQuad.dispose()}};var C=class extends v{constructor(e,r){super(),this.scene=e,this.camera=r,this.clear=!0,this.needsSwap=!1,this.inverse=!1}render(e,r,o){let s=e.getContext(),t=e.state;t.buffers.color.setMask(!1),t.buffers.depth.setMask(!1),t.buffers.color.setLocked(!0),t.buffers.depth.setLocked(!0);let n,h;this.inverse?(n=0,h=1):(n=1,h=0),t.buffers.stencil.setTest(!0),t.buffers.stencil.setOp(s.REPLACE,s.REPLACE,s.REPLACE),t.buffers.stencil.setFunc(s.ALWAYS,n,4294967295),t.buffers.stencil.setClear(h),t.buffers.stencil.setLocked(!0),e.setRenderTarget(o),this.clear&&e.clear(),e.render(this.scene,this.camera),e.setRenderTarget(r),this.clear&&e.clear(),e.render(this.scene,this.camera),t.buffers.color.setLocked(!1),t.buffers.depth.setLocked(!1),t.buffers.color.setMask(!0),t.buffers.depth.setMask(!0),t.buffers.stencil.setLocked(!1),t.buffers.stencil.setFunc(s.EQUAL,1,4294967295),t.buffers.stencil.setOp(s.KEEP,s.KEEP,s.KEEP),t.buffers.stencil.setLocked(!0)}},F=class extends v{constructor(){super(),this.needsSwap=!1}render(e){e.state.buffers.stencil.setLocked(!1),e.state.buffers.stencil.setTest(!1)}};var O=class{constructor(e,r){if(this.renderer=e,this._pixelRatio=e.getPixelRatio(),r===void 0){let o=e.getSize(new Z);this._width=o.width,this._height=o.height,r=new de(this._width*this._pixelRatio,this._height*this._pixelRatio,{type:he}),r.texture.name="EffectComposer.rt1"}else this._width=r.width,this._height=r.height;this.renderTarget1=r,this.renderTarget2=r.clone(),this.renderTarget2.texture.name="EffectComposer.rt2",this.writeBuffer=this.renderTarget1,this.readBuffer=this.renderTarget2,this.renderToScreen=!0,this.passes=[],this.copyPass=new y(S),this.copyPass.material.blending=ce,this.timer=new me}swapBuffers(){let e=this.readBuffer;this.readBuffer=this.writeBuffer,this.writeBuffer=e}addPass(e){this.passes.push(e),e.setSize(this._width*this._pixelRatio,this._height*this._pixelRatio)}insertPass(e,r){this.passes.splice(r,0,e),e.setSize(this._width*this._pixelRatio,this._height*this._pixelRatio)}removePass(e){let r=this.passes.indexOf(e);r!==-1&&this.passes.splice(r,1)}isLastEnabledPass(e){for(let r=e+1;r<this.passes.length;r++)if(this.passes[r].enabled)return!1;return!0}render(e){this.timer.update(),e===void 0&&(e=this.timer.getDelta());let r=this.renderer.getRenderTarget(),o=!1;for(let s=0,t=this.passes.length;s<t;s++){let n=this.passes[s];if(n.enabled!==!1){if(n.renderToScreen=this.renderToScreen&&this.isLastEnabledPass(s),n.render(this.renderer,this.writeBuffer,this.readBuffer,e,o),n.needsSwap){if(o){let h=this.renderer.getContext(),l=this.renderer.state.buffers.stencil;l.setFunc(h.NOTEQUAL,1,4294967295),this.copyPass.render(this.renderer,this.writeBuffer,this.readBuffer,e),l.setFunc(h.EQUAL,1,4294967295)}this.swapBuffers()}C!==void 0&&(n instanceof C?o=!0:n instanceof F&&(o=!1))}}this.renderer.setRenderTarget(r)}reset(e){if(e===void 0){let r=this.renderer.getSize(new Z);this._pixelRatio=this.renderer.getPixelRatio(),this._width=r.width,this._height=r.height,e=this.renderTarget1.clone(),e.setSize(this._width*this._pixelRatio,this._height*this._pixelRatio)}this.renderTarget1.dispose(),this.renderTarget2.dispose(),this.renderTarget1=e,this.renderTarget2=e.clone(),this.writeBuffer=this.renderTarget1,this.readBuffer=this.renderTarget2}setSize(e,r){this._width=e,this._height=r;let o=this._width*this._pixelRatio,s=this._height*this._pixelRatio;this.renderTarget1.setSize(o,s),this.renderTarget2.setSize(o,s);for(let t=0;t<this.passes.length;t++)this.passes[t].setSize(o,s)}setPixelRatio(e){this._pixelRatio=e,this.setSize(this._width,this._height)}dispose(){this.renderTarget1.dispose(),this.renderTarget2.dispose(),this.copyPass.dispose()}};import{Color as pe}from"three";var H=class extends v{constructor(e,r,o=null,s=null,t=null){super(),this.scene=e,this.camera=r,this.overrideMaterial=o,this.clearColor=s,this.clearAlpha=t,this.clear=!0,this.clearDepth=!1,this.needsSwap=!1,this.isRenderPass=!0,this._oldClearColor=new pe}render(e,r,o){let s=e.autoClear;e.autoClear=!1;let t,n;this.overrideMaterial!==null&&(n=this.scene.overrideMaterial,this.scene.overrideMaterial=this.overrideMaterial),this.clearColor!==null&&(e.getClearColor(this._oldClearColor),e.setClearColor(this.clearColor,e.getClearAlpha())),this.clearAlpha!==null&&(t=e.getClearAlpha(),e.setClearAlpha(this.clearAlpha)),this.clearDepth==!0&&e.clearDepth(),e.setRenderTarget(this.renderToScreen?null:o),this.clear===!0&&e.clear(e.autoClearColor,e.autoClearDepth,e.autoClearStencil),e.render(this.scene,this.camera),this.clearColor!==null&&e.setClearColor(this._oldClearColor),this.clearAlpha!==null&&e.setClearAlpha(t),this.overrideMaterial!==null&&(this.scene.overrideMaterial=n),e.autoClear=s}};import{AdditiveBlending as ve,Color as J,HalfFloatType as L,MeshBasicMaterial as be,ShaderMaterial as N,UniformsUtils as $,Vector2 as _,Vector3 as B,WebGLRenderTarget as k}from"three";import{Color as ge}from"three";var j={name:"LuminosityHighPassShader",uniforms:{tDiffuse:{value:null},luminosityThreshold:{value:1},smoothWidth:{value:1},defaultColor:{value:new ge(0)},defaultOpacity:{value:0}},vertexShader:`

		varying vec2 vUv;

		void main() {

			vUv = uv;

			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		uniform sampler2D tDiffuse;
		uniform vec3 defaultColor;
		uniform float defaultOpacity;
		uniform float luminosityThreshold;
		uniform float smoothWidth;

		varying vec2 vUv;

		void main() {

			vec4 texel = clamp( texture2D( tDiffuse, vUv ), 0.0, 65504.0 ); // clamp to the half float range to prevent NaN, negative and infinite values from propagating

			float v = luminance( texel.xyz );

			vec4 outputColor = vec4( defaultColor.rgb, defaultOpacity );

			float alpha = smoothstep( luminosityThreshold, luminosityThreshold + smoothWidth, v );

			gl_FragColor = mix( outputColor, texel, alpha );

		}`};var E=class a extends v{constructor(e,r=1,o,s){super(),this.strength=r,this.radius=o,this.threshold=s,this.resolution=e!==void 0?new _(e.x,e.y):new _(256,256),this.clearColor=new J(0,0,0),this.needsSwap=!1,this.renderTargetsHorizontal=[],this.renderTargetsVertical=[],this.nMips=5;let t=Math.round(this.resolution.x/2),n=Math.round(this.resolution.y/2);this.renderTargetBright=new k(t,n,{type:L,depthBuffer:!1}),this.renderTargetBright.texture.name="UnrealBloomPass.bright",this.renderTargetBright.texture.generateMipmaps=!1;for(let i=0;i<this.nMips;i++){let f=new k(t,n,{type:L,depthBuffer:!1});f.texture.name="UnrealBloomPass.h"+i,f.texture.generateMipmaps=!1,this.renderTargetsHorizontal.push(f);let c=new k(t,n,{type:L,depthBuffer:!1});c.texture.name="UnrealBloomPass.v"+i,c.texture.generateMipmaps=!1,this.renderTargetsVertical.push(c),t=Math.round(t/2),n=Math.round(n/2)}let h=j;this.highPassUniforms=$.clone(h.uniforms),this.highPassUniforms.luminosityThreshold.value=s,this.highPassUniforms.smoothWidth.value=.01,this.materialHighPassFilter=new N({uniforms:this.highPassUniforms,vertexShader:h.vertexShader,fragmentShader:h.fragmentShader}),this.separableBlurMaterials=[];let l=[6,10,14,18,22];t=Math.round(this.resolution.x/2),n=Math.round(this.resolution.y/2);for(let i=0;i<this.nMips;i++)this.separableBlurMaterials.push(this._getSeparableBlurMaterial(l[i])),this.separableBlurMaterials[i].uniforms.invSize.value=new _(1/t,1/n),t=Math.round(t/2),n=Math.round(n/2);this.compositeMaterial=this._getCompositeMaterial(this.nMips),this.compositeMaterial.uniforms.blurTexture1.value=this.renderTargetsVertical[0].texture,this.compositeMaterial.uniforms.blurTexture2.value=this.renderTargetsVertical[1].texture,this.compositeMaterial.uniforms.blurTexture3.value=this.renderTargetsVertical[2].texture,this.compositeMaterial.uniforms.blurTexture4.value=this.renderTargetsVertical[3].texture,this.compositeMaterial.uniforms.blurTexture5.value=this.renderTargetsVertical[4].texture,this.compositeMaterial.uniforms.bloomStrength.value=r,this.compositeMaterial.uniforms.bloomRadius.value=.1;let m=[1,.8,.6,.4,.2];this.compositeMaterial.uniforms.bloomFactors.value=m,this.bloomTintColors=[new B(1,1,1),new B(1,1,1),new B(1,1,1),new B(1,1,1),new B(1,1,1)],this.compositeMaterial.uniforms.bloomTintColors.value=this.bloomTintColors,this.copyUniforms=$.clone(S.uniforms),this.blendMaterial=new N({uniforms:this.copyUniforms,vertexShader:S.vertexShader,fragmentShader:S.fragmentShader,premultipliedAlpha:!0,blending:ve,depthTest:!1,depthWrite:!1,transparent:!0}),this._oldClearColor=new J,this._oldClearAlpha=1,this._basic=new be,this._fsQuad=new M(null)}dispose(){for(let e=0;e<this.renderTargetsHorizontal.length;e++)this.renderTargetsHorizontal[e].dispose();for(let e=0;e<this.renderTargetsVertical.length;e++)this.renderTargetsVertical[e].dispose();this.renderTargetBright.dispose();for(let e=0;e<this.separableBlurMaterials.length;e++)this.separableBlurMaterials[e].dispose();this.materialHighPassFilter.dispose(),this.compositeMaterial.dispose(),this.blendMaterial.dispose(),this._basic.dispose(),this._fsQuad.dispose()}setSize(e,r){let o=Math.round(e/2),s=Math.round(r/2);this.renderTargetBright.setSize(o,s);for(let t=0;t<this.nMips;t++)this.renderTargetsHorizontal[t].setSize(o,s),this.renderTargetsVertical[t].setSize(o,s),this.separableBlurMaterials[t].uniforms.invSize.value=new _(1/o,1/s),o=Math.round(o/2),s=Math.round(s/2)}render(e,r,o,s,t){e.getClearColor(this._oldClearColor),this._oldClearAlpha=e.getClearAlpha();let n=e.autoClear;e.autoClear=!1,e.setClearColor(this.clearColor,0),t&&e.state.buffers.stencil.setTest(!1),this.renderToScreen&&(this._fsQuad.material=this._basic,this._basic.map=o.texture,e.setRenderTarget(null),e.clear(),this._fsQuad.render(e)),this.highPassUniforms.tDiffuse.value=o.texture,this.highPassUniforms.luminosityThreshold.value=this.threshold,this._fsQuad.material=this.materialHighPassFilter,e.setRenderTarget(this.renderTargetBright),e.clear(),this._fsQuad.render(e);let h=this.renderTargetBright;for(let l=0;l<this.nMips;l++)this._fsQuad.material=this.separableBlurMaterials[l],this.separableBlurMaterials[l].uniforms.colorTexture.value=h.texture,this.separableBlurMaterials[l].uniforms.direction.value=a.BlurDirectionX,e.setRenderTarget(this.renderTargetsHorizontal[l]),e.clear(),this._fsQuad.render(e),this.separableBlurMaterials[l].uniforms.colorTexture.value=this.renderTargetsHorizontal[l].texture,this.separableBlurMaterials[l].uniforms.direction.value=a.BlurDirectionY,e.setRenderTarget(this.renderTargetsVertical[l]),e.clear(),this._fsQuad.render(e),h=this.renderTargetsVertical[l];this._fsQuad.material=this.compositeMaterial,this.compositeMaterial.uniforms.bloomStrength.value=this.strength,this.compositeMaterial.uniforms.bloomRadius.value=this.radius,this.compositeMaterial.uniforms.bloomTintColors.value=this.bloomTintColors,e.setRenderTarget(this.renderTargetsHorizontal[0]),e.clear(),this._fsQuad.render(e),this._fsQuad.material=this.blendMaterial,this.copyUniforms.tDiffuse.value=this.renderTargetsHorizontal[0].texture,t&&e.state.buffers.stencil.setTest(!0),this.renderToScreen?(e.setRenderTarget(null),this._fsQuad.render(e)):(e.setRenderTarget(o),this._fsQuad.render(e)),e.setClearColor(this._oldClearColor,this._oldClearAlpha),e.autoClear=n}_getSeparableBlurMaterial(e){let r=[],o=e/3;for(let n=0;n<e;n++)r.push(.39894*Math.exp(-.5*n*n/(o*o))/o);let s=[],t=[];for(let n=1;n<e;n+=2){let h=r[n],l=n+1<e?r[n+1]:0,m=h+l;s.push((n*h+(n+1)*l)/m),t.push(m)}return new N({defines:{KERNEL_PAIRS:s.length},uniforms:{colorTexture:{value:null},invSize:{value:new _(.5,.5)},direction:{value:new _(.5,.5)},centerWeight:{value:r[0]},gaussianOffsets:{value:s},gaussianWeights:{value:t}},vertexShader:`

				varying vec2 vUv;

				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}`,fragmentShader:`

				#include <common>

				varying vec2 vUv;

				uniform sampler2D colorTexture;
				uniform vec2 invSize;
				uniform vec2 direction;
				uniform float centerWeight;
				uniform float gaussianOffsets[KERNEL_PAIRS];
				uniform float gaussianWeights[KERNEL_PAIRS];

				void main() {

					vec3 diffuseSum = texture2D( colorTexture, vUv ).rgb * centerWeight;

					for ( int i = 0; i < KERNEL_PAIRS; i ++ ) {

						vec2 uvOffset = direction * invSize * gaussianOffsets[ i ];
						vec3 sample1 = texture2D( colorTexture, vUv + uvOffset ).rgb;
						vec3 sample2 = texture2D( colorTexture, vUv - uvOffset ).rgb;
						diffuseSum += ( sample1 + sample2 ) * gaussianWeights[ i ];

					}

					gl_FragColor = vec4( diffuseSum, 1.0 );

				}`})}_getCompositeMaterial(e){return new N({defines:{NUM_MIPS:e},uniforms:{blurTexture1:{value:null},blurTexture2:{value:null},blurTexture3:{value:null},blurTexture4:{value:null},blurTexture5:{value:null},bloomStrength:{value:1},bloomFactors:{value:null},bloomTintColors:{value:null},bloomRadius:{value:0}},vertexShader:`

				varying vec2 vUv;

				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}`,fragmentShader:`

				varying vec2 vUv;

				uniform sampler2D blurTexture1;
				uniform sampler2D blurTexture2;
				uniform sampler2D blurTexture3;
				uniform sampler2D blurTexture4;
				uniform sampler2D blurTexture5;
				uniform float bloomStrength;
				uniform float bloomRadius;
				uniform float bloomFactors[NUM_MIPS];
				uniform vec3 bloomTintColors[NUM_MIPS];

				float lerpBloomFactor( const in float factor ) {

					float mirrorFactor = 1.2 - factor;
					return mix( factor, mirrorFactor, bloomRadius );

				}

				void main() {

					// 3.0 for backwards compatibility with previous alpha-based intensity
					vec3 bloom = 3.0 * bloomStrength * (
						lerpBloomFactor( bloomFactors[ 0 ] ) * bloomTintColors[ 0 ] * texture2D( blurTexture1, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 1 ] ) * bloomTintColors[ 1 ] * texture2D( blurTexture2, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 2 ] ) * bloomTintColors[ 2 ] * texture2D( blurTexture3, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 3 ] ) * bloomTintColors[ 3 ] * texture2D( blurTexture4, vUv ).rgb +
						lerpBloomFactor( bloomFactors[ 4 ] ) * bloomTintColors[ 4 ] * texture2D( blurTexture5, vUv ).rgb
					);

					float bloomAlpha = max( bloom.r, max( bloom.g, bloom.b ) );
					gl_FragColor = vec4( bloom, bloomAlpha );

				}`})}};E.BlurDirectionX=new _(1,0);E.BlurDirectionY=new _(0,1);import{ColorManagement as xe,RawShaderMaterial as Te,UniformsUtils as Me,LinearToneMapping as _e,ReinhardToneMapping as Ae,CineonToneMapping as we,AgXToneMapping as Se,ACESFilmicToneMapping as ye,NeutralToneMapping as Ce,CustomToneMapping as Be,SRGBTransfer as Ee}from"three";var R={name:"OutputShader",uniforms:{tDiffuse:{value:null},toneMappingExposure:{value:1}},vertexShader:`
		precision highp float;

		uniform mat4 modelViewMatrix;
		uniform mat4 projectionMatrix;

		attribute vec3 position;
		attribute vec2 uv;

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,fragmentShader:`

		precision highp float;

		uniform sampler2D tDiffuse;

		#include <tonemapping_pars_fragment>
		#include <colorspace_pars_fragment>

		varying vec2 vUv;

		void main() {

			gl_FragColor = texture2D( tDiffuse, vUv );

			// tone mapping

			#ifdef LINEAR_TONE_MAPPING

				gl_FragColor.rgb = LinearToneMapping( gl_FragColor.rgb );

			#elif defined( REINHARD_TONE_MAPPING )

				gl_FragColor.rgb = ReinhardToneMapping( gl_FragColor.rgb );

			#elif defined( CINEON_TONE_MAPPING )

				gl_FragColor.rgb = CineonToneMapping( gl_FragColor.rgb );

			#elif defined( ACES_FILMIC_TONE_MAPPING )

				gl_FragColor.rgb = ACESFilmicToneMapping( gl_FragColor.rgb );

			#elif defined( AGX_TONE_MAPPING )

				gl_FragColor.rgb = AgXToneMapping( gl_FragColor.rgb );

			#elif defined( NEUTRAL_TONE_MAPPING )

				gl_FragColor.rgb = NeutralToneMapping( gl_FragColor.rgb );

			#elif defined( CUSTOM_TONE_MAPPING )

				gl_FragColor.rgb = CustomToneMapping( gl_FragColor.rgb );

			#endif

			// color space

			#ifdef SRGB_TRANSFER

				gl_FragColor = sRGBTransferOETF( gl_FragColor );

			#endif

		}`};var V=class extends v{constructor(){super(),this.isOutputPass=!0,this.uniforms=Me.clone(R.uniforms),this.material=new Te({name:R.name,uniforms:this.uniforms,vertexShader:R.vertexShader,fragmentShader:R.fragmentShader}),this._fsQuad=new M(this.material),this._outputColorSpace=null,this._toneMapping=null}render(e,r,o){this.uniforms.tDiffuse.value=o.texture,this.uniforms.toneMappingExposure.value=e.toneMappingExposure,(this._outputColorSpace!==e.outputColorSpace||this._toneMapping!==e.toneMapping)&&(this._outputColorSpace=e.outputColorSpace,this._toneMapping=e.toneMapping,this.material.defines={},xe.getTransfer(this._outputColorSpace)===Ee&&(this.material.defines.SRGB_TRANSFER=""),this._toneMapping===_e?this.material.defines.LINEAR_TONE_MAPPING="":this._toneMapping===Ae?this.material.defines.REINHARD_TONE_MAPPING="":this._toneMapping===we?this.material.defines.CINEON_TONE_MAPPING="":this._toneMapping===ye?this.material.defines.ACES_FILMIC_TONE_MAPPING="":this._toneMapping===Se?this.material.defines.AGX_TONE_MAPPING="":this._toneMapping===Ce?this.material.defines.NEUTRAL_TONE_MAPPING="":this._toneMapping===Be&&(this.material.defines.CUSTOM_TONE_MAPPING=""),this.material.needsUpdate=!0),this.renderToScreen===!0?(e.setRenderTarget(null),this._fsQuad.render(e)):(e.setRenderTarget(r),this.clear&&e.clear(e.autoClearColor,e.autoClearDepth,e.autoClearStencil),this._fsQuad.render(e))}dispose(){this.material.dispose(),this._fsQuad.dispose()}};import{BufferAttribute as Re,BufferGeometry as Pe,Float32BufferAttribute as ct,FloatType as ze,InstancedBufferAttribute as mt,InterleavedBuffer as dt,InterleavedBufferAttribute as pt,MathUtils as gt,TriangleFanDrawMode as vt,TriangleStripDrawMode as bt,TrianglesDrawMode as xt,Uint16BufferAttribute as Ue,Uint32BufferAttribute as Ie,Vector3 as Tt,Vector4 as Mt}from"three";function Fe(a,e=!1){let r=a[0].index!==null,o=new Set(Object.keys(a[0].attributes)),s=new Set(Object.keys(a[0].morphAttributes)),t={},n={},h=a[0].morphTargetsRelative,l=new Pe;l.morphTargetsRelative=h;let m=0;for(let i=0;i<a.length;++i){let f=a[i],c=0,g=0;if(r!==(f.index!==null))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+". All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them."),null;for(let u in f.attributes){if(!o.has(u))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+'. All geometries must have compatible attributes; make sure "'+u+'" attribute exists among all geometries, or in none of them.'),null;t[u]===void 0&&(t[u]=[]),t[u].push(f.attributes[u]),c++}if(c!==o.size)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+". Make sure all geometries have the same number of attributes."),null;if(h!==f.morphTargetsRelative)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+". .morphTargetsRelative must be consistent throughout all geometries."),null;for(let u in f.morphAttributes){if(!s.has(u))return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+".  .morphAttributes must be consistent throughout all geometries."),null;if(f.morphAttributes[u].length!==a[0].morphAttributes[u].length)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+'. All geometries must have the same number of morph targets for the "'+u+'" morph attribute.'),null;n[u]===void 0&&(n[u]=[]),n[u].push(f.morphAttributes[u]),g++}if(g!==s.size)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+". Make sure all geometries have the same number of morph attributes."),null;if(e){let u;if(r)u=f.index.count;else if(f.attributes.position!==void 0)u=f.attributes.position.count;else return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index "+i+". The geometry must have either an index or a position attribute"),null;l.addGroup(m,u,i),m+=u}}if(r){let i=0,f=[];for(let c=0;c<a.length;++c){let g=a[c].index;for(let u=0;u<g.count;++u)f.push(g.getX(u)+i);i+=a[c].attributes.position.count}l.setIndex(f)}for(let i in t){let f=ee(t[i]);if(!f)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the "+i+" attribute."),null;l.setAttribute(i,f)}for(let i in n){let f=n[i][0].length;if(f!==0){l.morphAttributes=l.morphAttributes||{},l.morphAttributes[i]=[];for(let c=0;c<f;++c){let g=[];for(let T=0;T<n[i].length;++T)g.push(n[i][T][c]);let u=ee(g);if(!u)return console.error("THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the "+i+" morphAttribute."),null;l.morphAttributes[i].push(u)}}}return l}function ee(a){let e,r,o,s=-1,t=0;for(let m=0;m<a.length;++m){let i=a[m];if(e===void 0&&(e=i.array.constructor),e!==i.array.constructor)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes."),null;if(r===void 0&&(r=i.itemSize),r!==i.itemSize)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes."),null;if(o===void 0&&(o=i.normalized),o!==i.normalized)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes."),null;let f=i.isInterleavedBufferAttribute?ze:i.gpuType;if(s===-1&&(s=f),s!==f)return console.error("THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes."),null;t+=i.count*r}let n=new e(t),h=new Re(n,r,o),l=0;for(let m=0;m<a.length;++m){let i=a[m];if(i.isInterleavedBufferAttribute){let f=l/r;for(let c=0,g=i.count;c<g;c++)for(let u=0;u<r;u++){let T=i.getComponent(c,u);h.setComponent(c+f,u,T)}}else n.set(i.array,l);l+=i.count*r}return s!==void 0&&(h.gpuType=s),h}var se=new Float64Array(1),te=new Int32Array(se.buffer);function Ne(a,e=1e-4){e=Math.max(e,Number.EPSILON);let r=a.getIndex(),o=Object.values(a.attributes),s=0;for(let p of o)s+=p.itemSize;let t=o.length>0?o[0].count:0,n=r?r.count:t,h=e*.5,l=Math.pow(10,Math.log10(1/e)),m=h*l,i=new Float64Array(t*s),f=0;for(let p of o){let b=p.itemSize;for(let x=0;x<t;x++)for(let A=0;A<b;A++){let d=Math.trunc(p.getComponent(x,A)*l+m)+0;i[x*s+f+A]=d===d?d:.5}f+=b}let c=1;for(;c<t*2;)c<<=1;let g=c-1,u=new Uint32Array(c).fill(4294967295),T=new Uint32Array(t).fill(4294967295),X=new Uint32Array(t),G=new Uint32Array(n),P=0;for(let p=0;p<n;p++){let b=r?r.getX(p):p,x=T[b];if(x===4294967295){let A=b*s,d=-2128831035;for(let w=0;w<s;w++)se[0]=i[A+w],d^=te[0]^te[1],d=Math.imul(d,2654435761),d^=d>>>16;d=Math.imul(d,2246822507),d^=d>>>13,d=Math.imul(d,3266489909),d^=d>>>16;let U=d&g;for(;;){let w=u[U];if(w===4294967295){X[P]=b,x=P++,u[U]=b;break}let ie=w*s,q=!0;for(let I=0;I<s;I++)if(i[ie+I]!==i[A+I]){q=!1;break}if(q){x=T[w];break}U=U+1&g}T[b]=x}G[p]=x}let Q=X.subarray(0,P),W=new Map,z=a.clone();for(let p in a.attributes)z.setAttribute(p,re(a.attributes[p],Q,W));for(let p in a.morphAttributes)z.morphAttributes[p]=a.morphAttributes[p].map(b=>re(b,Q,W));return z.setIndex(P>65535?new Ie(G.buffer,1):new Ue(G,1)),z}function re(a,e,r=new Map){let o=a.isInterleavedBufferAttribute,s=o?a.data:a,t=o?s.stride:a.itemSize,n=o?r.get(s):void 0;if(n===void 0){let l=new s.array.constructor(e.length*t);for(let m=0;m<e.length;m++)for(let i=0;i<t;i++)l[m*t+i]=s.array[e[m]*t+i];n=o?new s.constructor(l,t,s.meshPerAttribute):new a.constructor(l,a.itemSize,a.normalized,a.meshPerAttribute),n.setUsage(s.usage),o&&r.set(s,n)}let h=o?new a.constructor(n,a.itemSize,a.offset,a.normalized):n;return h.name=a.name,o||(h.gpuType=a.gpuType),h}export{O as EffectComposer,V as OutputPass,H as RenderPass,y as ShaderPass,E as UnrealBloomPass,Fe as mergeGeometries,Ne as mergeVertices};
