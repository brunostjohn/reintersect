import {
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  type WebGLRenderer,
} from "three";

export const createSculptureEnvironment = (renderer: WebGLRenderer) => {
  const environment = new Scene();
  environment.background = new Color("#17151b");

  const geometry = new PlaneGeometry(1, 1);
  const panelDescriptions = [
    { position: [-4, 7, 12], size: [16, 12], color: "#f0edf3", strength: 4.8 },
    { position: [10, -3, 11], size: [6, 18], color: "#d5cfdf", strength: 2.2 },
    { position: [-14, -5, 2], size: [5, 18], color: "#e4e1e9", strength: 3.2 },
    { position: [0, -2, 16], size: [10, 13], color: "#ada6ba", strength: 0.65 },
  ] as const;
  const panels = panelDescriptions.map(
    ({ position: [x, y, z], size: [width, height], color, strength }) => {
      const material = new MeshBasicMaterial({
        color: new Color(color).multiplyScalar(strength),
        side: DoubleSide,
      });
      const panel = new Mesh(geometry, material);
      panel.position.set(x, y, z);
      panel.scale.set(width, height, 1);
      panel.lookAt(0, 0, 0);
      environment.add(panel);

      return panel;
    },
  );
  const generator = new PMREMGenerator(renderer);

  try {
    return generator.fromScene(environment, 0.045, 0.1, 60, { size: 128 });
  } finally {
    generator.dispose();
    geometry.dispose();
    panels.forEach(({ material }) => {
      material.dispose();
    });
    environment.clear();
  }
};
