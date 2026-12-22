// Run checkLoops() in a browser on the local site. The application never imports this test.
export async function checkLoops() {
  const { layers, crossfade, loopChannel } = await import(new URL('js/sound-model.js', document.baseURI));
  const ctx = new OfflineAudioContext(2, 1, 48000);
  const results = [];
  for (const name of layers) {
    const response = await fetch('./audio/' + name + '.m4a');
    const bytes = await response.arrayBuffer();
    const type = String.fromCharCode(...new Uint8Array(bytes, 4, 8));
    const buffer = await ctx.decodeAudioData(bytes);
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
    results.push({ name, type, bytes: bytes.byteLength, seconds: buffer.duration, loop: n / rate,
      joins, minimum, pass: type === 'ftypM4A ' && buffer.duration >= 30 && buffer.duration <= 60 &&
        crossfade >= 1 && joins.every(j => j.difference <= 3) && minimum >= -60 });
  }
  return { results, pass: results.every(row => row.pass) && results.reduce((s, r) => s + r.bytes, 0) <= 5000000 };
}
