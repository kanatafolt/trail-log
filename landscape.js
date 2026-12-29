// Draw at low resolution so the ridgelines and reflections stay pixel sharp.
export function landscape(canvas) {
  if (!canvas) return;
  const c = canvas.getContext("2d");
  let seed = 82;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rect = (x, y, w, h, color) => {
    c.fillStyle = color;
    c.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
  };
  const gradient = c.createLinearGradient(0, 0, 0, 94);
  ["#514494", "#9561cd", "#ea8db5", "#ffbe91", "#ffdd99"].forEach((color, i) =>
    gradient.addColorStop(i / 4, color),
  );
  rect(0, 0, 520, 96, gradient);
  for (let i = 0; i < 135; i++) {
    let x = rand() * 520,
      y = rand() * 58;
    rect(x, y, 1, 1, "#fffddd");
    if (i % 12 === 0) {
      rect(x - 1, y, 3, 1, "white");
      rect(x, y - 2, 1, 5, "white");
    }
  }
  for (let i = 0; i < 25; i++) {
    let x = rand() * 520,
      y = 25 + rand() * 53;
    for (let j = 0; j < 10; j++)
      rect(
        x + rand() * 48,
        y - rand() * 4,
        rand() * 30,
        1 + rand() * 2,
        "#ffb6c344",
      );
  }
  for (let i = -19; i <= 19; i++) {
    let d = Math.round(Math.sqrt(380 - i * i));
    rect(363 - d, 58 + i, d * 2, 1, "#fff7bf");
  }
  for (let i = 0; i < 3; i++) {
    let h = 0;
    for (let x = 0; x < 520; x++) {
      h = h * 0.94 + rand() * 3 - 1.5;
      let y =
        54 +
        i * 12 +
        Math.sin(x * 0.023 + i) * 10 +
        Math.sin(x * 0.07 + i * 2) * 5 +
        h +
        Math.max(0, 24 - Math.abs(x - 360) * 0.32);
      rect(x, y, 1, 100, ["#b273ac", "#815ca6", "#524680"][i]);
    }
  }
  rect(0, 93, 520, 40, "#a780c6");
  for (let i = 0; i < 920; i++) {
    const y = rand() * 40;
    rect(
      rand() * 520,
      93 + y,
      rand() * 19,
      1,
      rand() > 0.5 ? "#fcaac177" : "#755bac88",
    );
    rect(
      363 + (rand() - 0.5) * (26 + y * 2),
      93 + y,
      rand() * 8,
      1,
      "#ffdf9233",
    );
  }
  function pine(x, y, h, color) {
    rect(x - 1, y - h, 2, h, color);
    for (let j = 1; j < h * 0.87; j++) {
      let w = Math.floor(0.2 * j * (0.62 + (j % 7) / 16));
      rect(x - w, y - h + j, w * 2 + 1, 1, color);
    }
  }
  for (let side of [0, 1])
    for (let i = 0; i < 235; i++) {
      const x = side ? 520 - i : i,
        y =
          82 + i * 0.14 + Math.sin(i * 0.06) * 3 + rand() * 2 + (side ? 5 : 0);
      if (i < (side ? 122 : 235)) {
        rect(x, y, 1, 146 - y, "#302861");
        if (rand() < 0.17)
          pine(x, y + 3, (1 - i / 235) * (12 + rand() * 43), "#302861");
      }
    }
  for (let [x, h] of [
    [12, 115],
    [37, 90],
    [59, 67],
    [90, 76],
    [117, 44],
    [449, 56],
    [482, 98],
    [505, 120],
    [467, 68],
    [420, 35],
  ])
    pine(x, 126, h, "#201d49");
  for (let i = 0; i < 520; i++) {
    let d = Math.abs(i - 325);
    rect(
      i,
      128 - d * 0.03 + Math.sin(i * 0.03) * 3 + rand() * 3,
      1,
      30,
      "#201d49",
    );
  }
  for (let i = 0; i < 80; i++)
    rect(rand() * 520, 124 + rand() * 12, 2, 2, "#ffbd77");
}
