# Lumen

A calm 3D place to meet. Lumen is the opposite of endless scrolling: walk through a quiet valley, sit by a fire, visit your cozy home, or switch to energy mode for music and lights.

This is the **first prototype**: one player, running in the browser on laptop and phone.

## What's in it

- **Calm or Energy**: one switch changes the whole world. Calm is golden hour with birdsong, fireflies and a soft pad. Energy is bright daylight with music and colourful plaza lights.
- **Lumen Plaza**: a big mall-like building with entrances for Talk rooms, Concert hall, Support circles and Hangouts (they open when multiplayer arrives).
- **Cozy town**: warm wooden houses with lit windows and chimney smoke, a fountain, benches and string lights.
- **Your home**: walk in. Fireplace, sofa, rug, books and a lamp. The roof lifts away when you're inside.
- **Blossom Garden** (for couples): pink cherry trees, a glowing heart arch, falling petals and a loveseat for two.
- **Nature**: hills, forests in autumn colours, a lake you can swim in, a campfire you can light and sit at.
- **Friendly animals**: deer, rabbits, foxes and ducks. They come closer when you're calm and you can pet them. Stand still and a robin may land on your head.
- **Villagers** run by the game (not real players): Ada the farmer tends her field, Lily waters the Blossom Garden, Tom fishes at the lake, Mia and Leo stroll the plaza, Noor reads on a bench, Sam rests by the campfire and Kai plays music (and dances in Energy mode).
- **Things to do**: pet an animal 3 times and it becomes your friend and follows you; collect flowers, shells and wood; fish at the lake; grow pumpkins, carrots and sunflowers beside your home; turn what you collect into decorations (chest inside your home); paint the view at an easel and hang it at home; take photos.
- **Today**: three new calm tasks every day, with stars for finishing them.
- **Relax mode**: your character wanders, sits, fishes and pets animals by itself while you watch. Move to take over.
- Progress is saved in your browser.

## Controls

| Laptop | Phone |
| --- | --- |
| WASD or arrows: walk | Left thumb: walk |
| Drag: look around, scroll: zoom | Drag right side: look |
| Shift: run, Space: jump | Jump button |
| E: interact (sit, light fire, pet) | Tap the prompt |
| Click the ground: walk there | Tap the ground: walk there |

**Mouse only or phone:** the see-through control bar at the bottom has arrows (hold to walk), Run and Jump. Hide or show it with the **Controls** button at the top.

All sound is generated live in the browser (Web Audio), so there are no audio files.

## Run it

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
npm run dev      # opens a local server, usually http://localhost:5173
npm run build    # makes one self-contained file: dist/index.html
```

## Code map

| File | What it does |
| --- | --- |
| `index.html` | Start screen and on-screen UI |
| `src/main.js` | Renderer, camera, controls, player movement, interactions |
| `src/world.js` | Sky, light, terrain, lake, trees, town, mall, houses, your home, campfire |
| `src/life.js` | Animals, bird flocks, the robin, fireflies, demo visitors |
| `src/avatar.js` | The character model and its walk, swim and sit animations |
| `src/fx.js` | Fire, smoke, hearts and water ripples |
| `src/audio.js` | Birds, wind, fire crackle and the energy-mode music |
| `src/util.js` | World layout, ground height, textures |

## Next steps

1. **Multiplayer**: see each other move and talk (for example Colyseus or Socket.io for positions, LiveKit for voice).
2. **Accounts and 18+ check**: sign-up, avatar customisation, friends and invites.
3. **Open the Plaza rooms**: talk rooms first, then concerts and support circles.
4. **Safety tools**: mute, block, report, personal bubble, host controls.
5. **Phone app**: wrap the web app for iOS and Android.
