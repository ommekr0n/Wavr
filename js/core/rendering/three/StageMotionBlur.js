import * as THREE from 'three';

const FULLSCREEN_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position, 1.0);
}
`;

const TEMPORAL_BLEND_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uCurrent;
uniform sampler2D uPrev;
uniform float uPersistence;

void main() {
    vec4 curr = texture2D(uCurrent, vUv);
    vec4 prev = texture2D(uPrev, vUv);
    gl_FragColor = vec4(mix(curr.rgb, prev.rgb, uPersistence), curr.a);
}
`;

/** GPU-native temporal motion blur accumulator for Cinematic Mode. */
export class StageMotionBlur {
    constructor() {
        const accumOpts = { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
        this.sceneTarget = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
        this.accumA = new THREE.WebGLRenderTarget(1, 1, accumOpts);
        this.accumB = new THREE.WebGLRenderTarget(1, 1, accumOpts);

        this.camera = new THREE.Camera();
        this.geometry = new THREE.PlaneGeometry(2, 2);

        this.blendUniforms = {
            uCurrent: { value: this.sceneTarget.texture },
            uPrev: { value: this.accumA.texture },
            uPersistence: { value: 0 }
        };
        this.blendMaterial = new THREE.ShaderMaterial({
            uniforms: this.blendUniforms,
            vertexShader: FULLSCREEN_VERTEX,
            fragmentShader: TEMPORAL_BLEND_FRAGMENT,
            depthTest: false,
            depthWrite: false,
            toneMapped: false
        });
        this.blendScene = new THREE.Scene();
        this.blendScene.add(new THREE.Mesh(this.geometry, this.blendMaterial));

        this.blitMaterial = new THREE.MeshBasicMaterial({
            map: this.accumB.texture,
            depthTest: false,
            depthWrite: false
        });
        this.blitScene = new THREE.Scene();
        this.blitScene.add(new THREE.Mesh(this.geometry, this.blitMaterial));

        this.primed = false;
    }

    resize(width, height, ratio) {
        const w = Math.max(1, Math.round(width * ratio));
        const h = Math.max(1, Math.round(height * ratio));
        this.sceneTarget.setSize(w, h);
        this.accumA.setSize(w, h);
        this.accumB.setSize(w, h);
        this.primed = false;
    }

    render(renderer, scene, camera, dt) {
        renderer.setRenderTarget(this.sceneTarget);
        renderer.render(scene, camera);

        this.blendUniforms.uPrev.value = this.accumA.texture;
        this.blendUniforms.uPersistence.value = this.primed ? Math.exp(-Math.max(dt, 0.001) * 22.0) : 0;

        renderer.setRenderTarget(this.accumB);
        renderer.render(this.blendScene, this.camera);

        this.blitMaterial.map = this.accumB.texture;
        renderer.setRenderTarget(null);
        renderer.render(this.blitScene, this.camera);

        const tmp = this.accumA;
        this.accumA = this.accumB;
        this.accumB = tmp;
        this.primed = true;
    }

    release() {
        this.sceneTarget.setSize(1, 1);
        this.accumA.setSize(1, 1);
        this.accumB.setSize(1, 1);
        this.primed = false;
    }

    dispose() {
        this.release();
        this.geometry.dispose();
        this.blendMaterial.dispose();
        this.blitMaterial.dispose();
        this.sceneTarget.dispose();
        this.accumA.dispose();
        this.accumB.dispose();
    }
}
