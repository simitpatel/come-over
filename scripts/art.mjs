// One-off: generate template art with fal, at build time only. The app never calls fal.
// Usage: FAL_KEY=... npm run art -- [name ...]   (no names = any that are missing)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';

const key = process.env.FAL_KEY ??
  readFileSync(`${homedir()}/.Renviron`, 'utf8').match(/^FAL_KEY\s*=\s*['"]?([^'"\s]+)/m)?.[1];
if (!key) throw new Error('FAL_KEY not found');

const END = ' Portrait composition. Absolutely no text, letters, numbers, logos, watermarks, borders or people.';
const ART = {
  supper: 'Gouache painting, seen from directly above: a dinner table with a deep tomato-red linen cloth. Along the bottom half, plates of pasta, torn bread, a halved lemon, olives, two glasses of red wine, a lit taper candle. The top half is only plain red tablecloth, flat and empty. Visible brushwork, warm, slightly naive shapes, mid-century cookbook illustration.',
  mirrorball: 'Flash photograph of a single mirrorball hanging low in a near-black room, in the lower half of the frame, throwing small scattered flecks of cobalt and magenta light over a dark wall. The upper half is dark and almost empty. 35mm film grain, real photograph, rich blacks.',
  cake: 'Full-bleed risograph illustration, flat pink colour running off all four edges with no margin and no visible sheet of paper: a tall, lopsided three-layer birthday cake with piped frosting and lit candles, in the lower two thirds. Only three inks: hot pink, sunflower yellow and deep blue, on a pale pink ground. Misregistered ink, grainy halftone, bold simple shapes. The top third is empty flat pale pink.',
  picnic: 'Full-bleed cut-paper collage, pale blue sky running off the top and side edges with no margin or frame: a summer picnic in long grass: a checked blanket, peaches, a bottle of lemonade, wild daisies and poppies, along the bottom half and creeping up the sides. The whole upper half is an empty flat pale sky blue. Crisp paper edges with soft real shadows, layered greens.',
  martini: 'Studio still life photograph of one martini glass with a green olive on a pick, standing in the lower half, on a dark bottle-green lacquer surface against a seamless bottle-green wall. One hard light from the left casts a long sharp shadow of the glass. The top half is empty green wall. Elegant, minimal, 1970s drinks advertisement.',
  house: 'Miniature handmade clay model of a small crooked house at dusk, in the lower half, all windows glowing warm orange, front door open, tiny potted plants and a few moving boxes on the step. Plain smooth lavender-blue dusk backdrop, the upper half empty. Stop-motion film set, soft light, shallow depth of field.',
  midnight: 'Long-exposure photograph of gold firework trails falling like willow branches, in the lower two thirds of the frame, over a very dark ink-blue sky with a little drifting smoke. The top third is dark and empty. Delicate thin lines, film grain, understated.',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Authorization: `Key ${key}`, 'Content-Type': 'application/json' };
const asked = process.argv.slice(2);
const names = asked.length ? asked : Object.keys(ART).filter((n) => !existsSync(`art-src/${n}.png`));

await Promise.all(names.map(async (name) => {
  const r = await fetch('https://queue.fal.run/fal-ai/nano-banana-pro', {
    method: 'POST', headers,
    body: JSON.stringify({ prompt: ART[name] + END, aspect_ratio: '4:5', resolution: '2K', output_format: 'png', num_images: 1 }),
  });
  const job = await r.json();
  if (!r.ok) throw new Error(`${name}: ${JSON.stringify(job).slice(0, 300)}`);
  for (let i = 0; i < 60; i++) {
    await sleep(4000);
    const s = await (await fetch(job.status_url, { headers })).json();
    if (s.status !== 'COMPLETED') continue;
    const out = await (await fetch(job.response_url, { headers })).json();
    if (!out.images?.[0]) throw new Error(`${name}: ${JSON.stringify(out).slice(0, 300)}`);
    writeFileSync(`art-src/${name}.png`, Buffer.from(await (await fetch(out.images[0].url)).arrayBuffer()));
    return console.log('done', name);
  }
  throw new Error(`${name}: timed out`);
}));
