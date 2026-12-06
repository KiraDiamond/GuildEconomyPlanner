export function territoryAtlas(canvas, world, tiles, pick, activate) {
  const context = canvas.getContext('2d');
  const allNames = Object.keys(world);
  let painted = [];
  let latest;
  const imagery = new Map();
  let magnification = 1;
  let offsetX = 0;
  let offsetY = 0;
  let gesture = null;
  let dragged = false;

  function location(event) {
    const bounds = canvas.getBoundingClientRect();
    return [(event.clientX - bounds.left) * canvas.width / bounds.width,
      (event.clientY - bounds.top) * canvas.height / bounds.height];
  }

  function at(event) {
    const [x, y] = location(event);
    return painted.findLast(cell => x >= cell.x && x <= cell.x + cell.width && y >= cell.y && y <= cell.y + cell.height)?.name;
  }

  function redraw() {
    if (latest) draw(...latest);
  }

  function move(x, y) {
    const limitX = canvas.width * magnification / 2;
    const limitY = canvas.height * magnification / 2;
    offsetX = Math.max(-limitX, Math.min(limitX, x));
    offsetY = Math.max(-limitY, Math.min(limitY, y));
    redraw();
  }

  function zoom(factor, x = canvas.width / 2, y = canvas.height / 2) {
    const next = Math.max(1, Math.min(12, magnification * factor));
    const ratio = next / magnification;
    magnification = next;
    move((offsetX + canvas.width / 2 - x) * ratio + x - canvas.width / 2,
      (offsetY + canvas.height / 2 - y) * ratio + y - canvas.height / 2);
  }

  function reset() {
    magnification = 1;
    move(0, 0);
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    const [x, y] = location(event);
    gesture = {pointer: event.pointerId, x, y, offsetX, offsetY};
    dragged = false;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const [x, y] = location(event);
    const dx = x - gesture.x;
    const dy = y - gesture.y;
    dragged ||= Math.hypot(dx, dy) >= 5;
    if (dragged) move(gesture.offsetX + dx, gesture.offsetY + dy);
  });
  canvas.addEventListener('lostpointercapture', () => { gesture = null; });
  canvas.addEventListener('click', event => {
    if (dragged) return;
    const name = at(event);
    if (name) pick(name);
  });
  canvas.addEventListener('dblclick', event => {
    const name = at(event);
    if (!dragged && name) activate(name);
  });
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.2 : 1 / 1.2, ...location(event));
  }, {passive: false});

  function draw(plan, extent, focus, terrain) {
    latest = [plan, extent, focus, terrain];
    const claim = Object.keys(plan.holdings);
    const visible = extent === 'claim' && claim.length ? [...claim, ...claim.flatMap(name => world[name].links)] : allNames;
    const names = [...new Set(visible)];
    const bounds = names.map(name => world[name].bounds);
    const minX = Math.min(...bounds.map(box => box[0]));
    const minY = Math.min(...bounds.map(box => box[1]));
    const maxX = Math.max(...bounds.map(box => box[2]));
    const maxY = Math.max(...bounds.map(box => box[3]));
    const margin = 22;
    const scale = magnification * Math.min((canvas.width - margin * 2) / (maxX - minX), (canvas.height - margin * 2) / (maxY - minY));
    const left = (canvas.width - (maxX - minX) * scale) / 2 + offsetX;
    const top = (canvas.height - (maxY - minY) * scale) / 2 + offsetY;
    const cells = new Map(names.map(name => {
      const [x1, y1, x2, y2] = world[name].bounds;
      return [name, {name, x: left + (x1 - minX) * scale, y: top + (y1 - minY) * scale,
        width: Math.max(3, (x2 - x1) * scale), height: Math.max(3, (y2 - y1) * scale)}];
    }));
    painted = [...cells.values()];

    context.fillStyle = '#101b26';
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (terrain) {
      const viewBounds = [minX - left / scale, minY - top / scale,
        minX + (canvas.width - left) / scale, minY + (canvas.height - top) / scale];
      for (const {url, x1, z1, x2, z2} of tiles) {
        if (x2 < viewBounds[0] || z2 < viewBounds[1] || x1 > viewBounds[2] || z1 > viewBounds[3]) continue;
        if (!imagery.has(url)) {
          const image = new Image();
          image.addEventListener('load', () => { if (latest[3]) draw(...latest); }, {once: true});
          imagery.set(url, image);
          image.src = url;
        }
        const image = imagery.get(url);
        if (image.naturalWidth) {
          context.drawImage(image, left + (x1 - minX) * scale, top + (z1 - minY) * scale,
            (x2 - x1 + 1) * scale, (z2 - z1 + 1) * scale);
        }
      }
    }
    context.lineWidth = 1;
    const drawn = new Set();
    for (const cell of painted) {
      for (const next of world[cell.name].links) {
        if (!cells.has(next) || drawn.has(next)) continue;
        const other = cells.get(next);
        const active = cell.name === focus || next === focus;
        const owned = Object.hasOwn(plan.holdings, cell.name) && Object.hasOwn(plan.holdings, next);
        context.strokeStyle = active ? '#ffdb91' : owned ? '#5d9e9b' : '#344659';
        context.beginPath();
        context.moveTo(cell.x + cell.width / 2, cell.y + cell.height / 2);
        context.lineTo(other.x + other.width / 2, other.y + other.height / 2);
        context.stroke();
      }
      drawn.add(cell.name);
    }
    for (const cell of painted) {
      const owned = Object.hasOwn(plan.holdings, cell.name);
      const isHQ = plan.headquarters === cell.name;
      context.fillStyle = isHQ ? '#f0bb5e' : owned ? (terrain ? '#2f9f8e80' : '#2f9f8e') :
        (terrain ? '#1d242e36' : '#26384b');
      context.strokeStyle = cell.name === focus ? '#ffdb91' : owned ? '#a8ffe8' : '#506077';
      context.fillRect(cell.x, cell.y, cell.width, cell.height);
      context.strokeRect(cell.x, cell.y, cell.width, cell.height);
    }
    const caption = cells.get(focus ?? plan.headquarters);
    if (caption) {
      context.font = '600 14px system-ui';
      const width = context.measureText(caption.name).width + 14;
      const x = Math.max(4, Math.min(caption.x, canvas.width - width - 4));
      const y = Math.max(4, caption.y - 23);
      context.fillStyle = '#142635';
      context.fillRect(x, y, width, 21);
      context.fillStyle = '#ffffff';
      context.fillText(caption.name, x + 7, y + 15);
    }
  }
  return {draw, zoom, reset};
}
