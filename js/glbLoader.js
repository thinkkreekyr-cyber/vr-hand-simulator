import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const glbCache = new Map();

/**
 * Loads and caches smooth-shaded Blender MCP .glb models cleanly in both
 * zero-build static GitHub Pages (`./public/models/<file>`) and Vite builds (`./models/<file>`).
 */
export function loadModelGLB(filename) {
  if (glbCache.has(filename)) {
    return glbCache.get(filename).then((gltf) => gltf.scene.clone(true));
  }
  const tryLoad = (url) =>
    new Promise((resolve, reject) => {
      loader.load(url, resolve, undefined, reject);
    });

  const promise = tryLoad(`./public/models/${filename}`).catch(() =>
    tryLoad(`./models/${filename}`)
  );
  glbCache.set(filename, promise);
  return promise.then((gltf) => gltf.scene.clone(true));
}
