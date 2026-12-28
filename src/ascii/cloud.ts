/** A surface as points: where each is, which way it faces, and how light it is. */
export interface Cloud {
  count: number;
  position: Float32Array;
  normal: Float32Array;
  tone: Float32Array;
  /** Points drawn in the second ribbon colour. */
  accent: Uint8Array;
}

/** Read the binary file written by tools/head/cloud.py. */
export function parseCloud(buffer: ArrayBuffer): Cloud {
  const view = new DataView(buffer);
  const magic = String.fromCharCode(...new Uint8Array(buffer, 0, 4));
  if (magic !== 'PTS1') throw new Error('not a point cloud');
  const count = view.getUint32(4, true);
  const scale = view.getFloat32(8, true);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const tone = new Float32Array(count);
  let at = 12;
  for (let i = 0; i < count * 3; i++, at += 2) position[i] = view.getInt16(at, true) * scale;
  const signed = new Int8Array(buffer, at, count * 3);
  for (let i = 0; i < count * 3; i++) normal[i] = signed[i] / 127;
  at += count * 3;
  const bytes = new Uint8Array(buffer, at, count);
  for (let i = 0; i < count; i++) tone[i] = bytes[i] / 255;
  return { count, position, normal, tone, accent: new Uint8Array(count) };
}

const loaded = new Map<string, Promise<Cloud>>();

export function loadCloud(url: string): Promise<Cloud> {
  let cloud = loaded.get(url);
  if (!cloud) {
    cloud = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`${url}: ${response.status}`);
      return response.arrayBuffer().then(parseCloud);
    });
    loaded.set(url, cloud);
  }
  return cloud;
}
