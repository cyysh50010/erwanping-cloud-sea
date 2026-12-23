// 1. From the repo root, run node tools/serve.mjs 8080 and open http://127.0.0.1:8080/.
// 2. In that tab's DevTools console, paste the function below without the export keyword.
// 3. Run await checkLoops() and inspect results, totalBytes and pass. Stop the server with Ctrl+C.
// The application never imports this test.
export async function checkLoops() {
  const { layers, crossfade, loopChannel } = await import(new URL('js/sound-model.js', document.baseURI));
  const ctx = new OfflineAudioContext(2, 1, 48000);
  const results = [];
  for (const name of [...layers, 'thunder1', 'thunder2', 'thunder3']) {
    const response = await fetch('./audio/' + name + '.m4a');
    if (!response.ok) throw new Error(name + ': HTTP ' + response.status);
    const data = await response.arrayBuffer();
    const bytes = data.byteLength; // decodeAudioData detaches its input buffer.
    const type = String.fromCharCode(...new Uint8Array(data, 4, 8));
    const buffer = await ctx.decodeAudioData(data);
    const seconds = buffer.duration;
    const valid = type === 'ftypM4A ' && bytes > 0;
    if (!layers.includes(name)) {
      results.push({ name, type, bytes, seconds, pass: valid && seconds > 0 && seconds <= 12 });
      continue;
    }
    const rate = buffer.sampleRate;
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      loopChannel(buffer.getChannelData(i), crossfade * rate));
    const n = channels[0].length;
    // Inspect the wrap, middle and end of the crossfade in a periodic sample stream.
    const sums = [0];
    for (let i = -2 * rate; i < (crossfade + 2) * rate; i++) {
      let sum = 0;
      for (const samples of channels) sum += samples[(n + i) % n] ** 2;
      sums.push(sums.at(-1) + sum / channels.length);
    }
    const rms = (start, width) => 10 * Math.log10((sums[start + width] - sums[start]) / width);
    const joins = [0, crossfade / 2, crossfade].map(t => {
      const j = (2 + t) * rate;
      const before = rms(j - rate, rate), after = rms(j, rate);
      return { t, before, after, difference: Math.abs(after - before) };
    });
    const width = rate / 20;
    let minimum = Infinity;
    for (let i = 0; i + width < sums.length; i++) minimum = Math.min(minimum, rms(i, width));
    results.push({ name, type, bytes, seconds, loop: n / rate,
      joins, minimum, pass: valid && seconds >= 30 && seconds <= 60 &&
        crossfade >= 1 && joins.every(j => j.difference <= 3) && minimum >= -60 });
  }
  const totalBytes = results.reduce((s, r) => s + r.bytes, 0);
  return { results, totalBytes, pass: results.length === 7 && results.every(row => row.pass) &&
    totalBytes > 0 && totalBytes <= 5000000 };
}
