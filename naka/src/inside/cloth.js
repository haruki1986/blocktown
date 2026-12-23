import * as THREE from 'three';

export const SHIRTS = ['#e8604f', '#3f8fd0', '#f2b632', '#4fa65a', '#9a63bd', '#f08a3c'];

export function createCloth() {
  const materials = [...SHIRTS, '#fff3df'].map(color => {
    const material = new THREE.MeshLambertMaterial({
      vertexColors: true, color: new THREE.Color().setScalar(1.45),
    });
    const shirtColor = { value: new THREE.Color(color) };
    material.onBeforeCompile = shader => {
      shader.uniforms.shirtColor = shirtColor;
      shader.fragmentShader = 'uniform vec3 shirtColor;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
        #ifdef USE_COLOR_ALPHA
          diffuseColor.rgb *= vColor.a < 0.9 ? shirtColor * (vColor.a / 0.8) : vColor.rgb;
        #else
          #include <color_fragment>
        #endif
      `);
    };
    material.customProgramCacheKey = () => 'resident-cloth';
    return material;
  });

  return {
    materialFor: shirt => Number.isInteger(shirt) && shirt >= 0 && shirt < SHIRTS.length
      ? materials[shirt] : materials[SHIRTS.length],
    dispose: () => materials.forEach(material => material.dispose()),
  };
}
