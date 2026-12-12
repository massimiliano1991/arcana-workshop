# The language of the pieces

A piece is data (JSON), never code: a list of simple solids with a place, a size and a colour. The same file is drawn big in a close-up and tiny on the map. Draw it in our solids language, or bring an OBJ with colours from whatever tool you use ([below](#an-obj-instead)).

## The space

Metres, at real size: a storey is 3 m, a house 8 to 11, a truck 8. `z` is up and the ground is `z = 0`. `x` goes right. The front looks at the viewer, towards **−y**. Vehicles and boats point towards **+x**. The piece stands in the middle, around (0, 0). The eye is 48° above the horizon; the sun comes from the left and the front.

## The file

```
{"name": "stone_well", "about": "what it is, in one line", "by": "your name",
 "variants": [{}, {"rosso": "blu"}],
 "parts": [ {"s": "box", "at": [0,0,0], "size": [10,8,6], "color": "calce"}, ... ]}
```

`name`: small letters, with `_` between words. `by` and `variants` are optional. A variant swaps one colour name for another, so ten houses aren't ten copies.

Every part has `s` (the solid), `at` (the centre of its **base**, `[x,y,z]`) and `color`. If needed:

- `rot`: degrees around z, or `[rx,ry,rz]`. It turns around `at`: first x, then y, then z.
- `repeat`: `[count,dx,dy,dz]`, or a list of those (rows of rows).
- `mirror`: `"x"` adds a copy on the other side of x = 0, `"y"` of y = 0, `"xy"` both.
- `glow`: `true` lights up at night (windows, lamps).

| solid | fields | good for |
|---|---|---|
| `box` | `size [x,y,z]`, `top` (how wide the top is compared with the base: 1 the same, 0 a point; or `[x,y]`) | walls, crates, steps |
| `gable` | `size`, `axis` `"x"` or `"y"` (the way the ridge runs) | pitched roof |
| `hip` | `size`, `ridge` (its length; 0 = pyramid) | hipped roof, spire |
| `shed` | `size` | roof with one slope, low at the front |
| `cyl` | `size [dx,dy,height]`, `top`, `n` sides, `smooth` | chimney, trunk; a cone with `"top":0` |
| `lathe` | `pts [[radius,z],...]` from the bottom up, `n`, `smooth`, `size` (stretches it) | anything turned: dome, jar, silo, heap. End at radius 0, or it stays open |
| `ball` | `size`, `rough` (0 to 0.3), `seed`, `n`, `smooth` | leaves, smoke. `at` is its lowest point |
| `dome` | `size`, `n` | half a ball |
| `plan` | `pts [[x,y],...]` seen from above, `size [0,0,height]`, `top`, `shift [x,y]` (moves the top) | hulls, odd floors; height 0 = a flat sheet |
| `side` | `pts [[x,z],...]` seen from the side, `size [0,depth,0]`, `top` | cabs, arches, a wall with its gable (`"rot":90`) |
| `beam` | `from`, `to` (`[x,y,z]`), `w` thickness, `n` sides. No `at` | masts, poles, ropes |

A wheel is a `cyl` lying down: with `"rot":[90,0,0]` it goes from `at` towards −y, as far as its height. Two faces in the same plane flicker: keep them 5 cm apart.

## Weight

In triangles, counted by the tool (`--kind`): `tree` 150, `house` 900, `vehicle` 900, `block` 1800 (a row of houses, a factory, a mine), `landmark` 2600 (a church, a palace, a station). These are ceilings: for the same beauty, fewer is better.

## Colours

The names are Italian, like the valley. Use a name; `#rrggbb` only when no name fits. `tegola*0.8` is darker, `tegola*1.2` lighter (one `*` only). **L\*** is the lightness of the paint, from 0 black to 100 white: the grass around your piece is 72.

| name | English | paint | L* | | name | English | paint | L* |
|---|---|---|---|---|---|---|---|---|
| `calce` | whitewash | `#f3e9d6` | 93 | | `finestra` | window | `#4f6670` | 42 |
| `crema` | cream | `#ecd9b4` | 87 | | `rosso` | red | `#c8402f` | 47 |
| `ocra` | ochre | `#dfb169` | 75 | | `arancio` | orange | `#e07a35` | 62 |
| `rosa` | pink plaster | `#dda188` | 71 | | `giallo` | yellow | `#e8b33a` | 76 |
| `terracotta` | terracotta | `#c97f5c` | 60 | | `verde` | green | `#3f7f5c` | 48 |
| `fango` | mud brick | `#cfa878` | 71 | | `blu` | blue | `#2f6f9f` | 45 |
| `bianco` | white | `#f6f2e8` | 96 | | `azzurro` | sky blue | `#79b4cf` | 70 |
| `mattone` | brick | `#b0614a` | 50 | | `prugna` | plum | `#7b4a63` | 38 |
| `pietra` | stone | `#b9ac98` | 71 | | `nero` | black | `#2a2624` | 16 |
| `pietra_scura` | dark stone | `#8d8373` | 55 | | `grano` | wheat | `#e9c250` | 80 |
| `tegola` | roof tile | `#c65f3b` | 52 | | `fieno` | hay | `#dcb95e` | 77 |
| `tegola_b` | roof tile, lighter | `#d3744a` | 59 | | `sacco` | sackcloth | `#d8c08d` | 79 |
| `tegola_c` | roof tile, darker | `#b04f33` | 46 | | `minerale` | iron ore | `#a5563b` | 46 |
| `ardesia` | slate | `#66707c` | 47 | | `carbone` | coal | `#3a3636` | 23 |
| `lamiera` | sheet metal | `#93a3a8` | 66 | | `erba` | grass | `#9fb35c` | 70 |
| `paglia` | straw | `#d9b35c` | 75 | | `foglia_b` | leaf, lighter | `#86ab50` | 66 |
| `rame` | green copper | `#6fa58f` | 64 | | `foglia` | leaf | `#6f9a4a` | 59 |
| `legno_chiaro` | light wood | `#c39a66` | 66 | | `foglia_scura` | dark leaf | `#4d7a44` | 47 |
| `legno` | wood | `#9a6b43` | 49 | | `olivo` | olive tree | `#9aa877` | 67 |
| `legno_scuro` | dark wood | `#5f432c` | 31 | | `palma` | palm | `#6c9b4f` | 59 |
| `porta` | door | `#6d4630` | 34 | | `pino` | pine | `#5d8a4c` | 53 |
| `persiana` | shutter, green | `#5f8a6b` | 54 | | `cipresso` | cypress | `#3f6a49` | 41 |
| `persiana_b` | shutter, brown | `#7a4f3a` | 38 | | `abete_b` | fir, lighter | `#4b7a5c` | 47 |
| `cassa` | crate | `#c08f55` | 63 | | `abete` | fir | `#3d6b58` | 42 |
| `cassa_blu` | blue crate | `#6f9fc0` | 63 | | `tronco` | trunk | `#7a5638` | 40 |
| `cromo` | chrome | `#cfd6da` | 85 | | `sabbia` | sand | `#e6cf99` | 84 |
| `ferro_chiaro` | light iron | `#8a949c` | 61 | | `terra` | earth | `#a37f55` | 56 |
| `ferro` | iron | `#4b5158` | 34 | | `terra_scura` | dark earth | `#7a5c40` | 41 |
| `ruggine` | rust | `#9c5436` | 44 | | `roccia` | rock | `#a39a91` | 64 |
| `oro` | gold | `#e2b24a` | 75 | | `roccia_scura` | dark rock | `#7d7670` | 50 |
| `gomma` | rubber | `#2e2c2d` | 18 | | `neve` | snow | `#f8f8f5` | 98 |
| `vetro` | glass | `#7fb0c4` | 69 | | `acqua` | water | `#5b98ba` | 60 |
| `vetro_scuro` | dark glass | `#35505f` | 33 | | `ombra` | shadow | `#6a5a48` | 39 |

## Look and check

```
python3 piece.py yours.json -o out.png      # big from two sides, then 48, 24 and 14 pixels
python3 piece.py yours.json --clay -o out.png
python3 piece.py yours.json --text          # the same piece in words, letters and numbers
python3 piece.py yours.json --check --kind house
```

`FIX` must be repaired (`--check` then exits with 1), `LOOK` is advice.

## Three examples

Save one as `yours.json` and draw it.

**A tree**: three masses, dark below and light on top.

```json
{"name":"umbrella_pine", "about":"an umbrella pine, bent by the sea wind", "variants":[{}, {"pino":"foglia"}],
 "parts":[
  {"s":"beam", "from":[-1.5,0,0], "to":[-0.1,0,6.4], "w":0.7, "n":5, "color":"tronco*1.4"},
  {"s":"ball", "at":[0.1,0,5.7], "size":[8.4,7.4,1.5], "n":7, "rough":0.12, "smooth":false, "color":"pino*0.5"},
  {"s":"ball", "at":[-0.2,-0.1,6.2], "size":[7.4,6.4,1.6], "n":7, "rough":0.15, "seed":3, "smooth":false, "color":"pino*1.1"},
  {"s":"ball", "at":[-0.9,-0.3,7], "size":[4.4,3.8,1.3], "n":6, "rough":0.2, "seed":5, "smooth":false, "color":"pino*1.8"}]}
```

**A well**: something turned, something mirrored, a roof in strips.

```json
{"name":"stone_well", "about":"the village well, with its bucket on the rim and a trough for the mules",
 "parts":[
  {"s":"cyl", "at":[0,0,0], "size":[4,4,0.25], "n":8, "smooth":false, "color":"pietra_scura"},
  {"s":"lathe", "at":[0,0,0.2], "pts":[[1.3,0],[1.2,0.95],[1.4,0.95],[1.4,1.25],[0.9,1.25],[0.9,0.8]], "n":10, "smooth":false, "color":"pietra*1.3"},
  {"s":"cyl", "at":[0,0,0.95], "size":[1.9,1.9,0.08], "n":10, "color":"acqua*0.5"},
  {"s":"box", "at":[1.15,0.2,0.2], "size":[0.35,0.45,3], "color":"legno_scuro", "mirror":"x"},
  {"s":"beam", "from":[-1.5,0.2,2.5], "to":[1.7,0.2,2.5], "w":0.28, "n":6, "color":"legno"},
  {"s":"beam", "from":[0.1,0.2,2.5], "to":[0.1,0.2,1], "w":0.1, "color":"sacco"},
  {"s":"gable", "at":[-1.1,0.2,3], "size":[1.1,2.5,0.75], "color":"tegola*1.2", "repeat":[2,2.2,0,0]},
  {"s":"gable", "at":[0,0.2,3.06], "size":[1.1,2.65,0.78], "color":"tegola"},
  {"s":"cyl", "at":[-0.55,-1.05,1.45], "size":[0.6,0.6,0.6], "top":1.25, "n":8, "color":"legno_chiaro"},
  {"s":"box", "at":[2.05,-0.9,0], "size":[0.9,2.2,0.75], "top":0.95, "color":"pietra"},
  {"s":"box", "at":[2.05,-0.9,0.76], "size":[0.5,1.75,0.04], "color":"acqua"}]}
```

**A tractor**: it points towards +x and its wheels lie down.

```json
{"name":"red_tractor", "about":"a 1950s tractor, with the farmer's straw hat left on the seat; it faces +x", "variants":[{}, {"rosso":"blu"}],
 "parts":[
  {"s":"side", "at":[0,0,0.7], "size":[0,0.95,0], "top":0.85, "color":"rosso", "pts":[[-0.3,0],[1.55,0],[1.7,0.2],[1.66,0.85],[1.45,1.02],[-0.3,1.15]]},
  {"s":"box", "at":[1.72,0,0.8], "size":[0.12,0.6,0.72], "color":"crema"},
  {"s":"box", "at":[-0.8,0,0.55], "size":[1.2,0.9,0.75], "color":"ferro"},
  {"s":"cyl", "at":[-0.8,1.25,0.88], "rot":[90,0,0], "size":[1.76,1.76,0.55], "n":12, "color":"gomma", "mirror":"y"},
  {"s":"cyl", "at":[-0.8,1.32,0.88], "rot":[90,0,0], "size":[0.95,0.95,0.6], "n":8, "color":"giallo", "mirror":"y"},
  {"s":"cyl", "at":[1.15,1.05,0.54], "rot":[90,0,0], "size":[1.08,1.08,0.38], "n":10, "color":"gomma", "mirror":"y"},
  {"s":"cyl", "at":[1.15,1.12,0.54], "rot":[90,0,0], "size":[0.55,0.55,0.4], "n":8, "color":"giallo", "mirror":"y"},
  {"s":"side", "at":[-0.8,0.85,0.88], "size":[0,0.75,0], "color":"rosso*1.2", "mirror":"y", "pts":[[-1.12,0.1],[-0.85,0.1],[-0.65,0.68],[0,0.93],[0.65,0.68],[0.85,0.1],[1.12,0.1],[0.85,0.88],[0,1.2],[-0.85,0.88]]},
  {"s":"box", "at":[-0.95,0,1.4], "size":[0.7,0.7,0.18], "color":"legno_scuro"},
  {"s":"lathe", "at":[-0.95,0,1.58], "pts":[[0.42,0],[0.42,0.06],[0.22,0.1],[0.18,0.32],[0,0.36]], "n":8, "color":"paglia"},
  {"s":"beam", "from":[-0.2,0,1.75], "to":[-0.45,0,2.1], "w":0.1, "color":"nero"},
  {"s":"cyl", "at":[-0.43,0,2.08], "rot":[0,-35,0], "size":[0.7,0.7,0.08], "n":8, "color":"nero"},
  {"s":"beam", "from":[0.8,0.2,1.6], "to":[0.8,0.2,2.8], "w":0.2, "n":6, "color":"nero"},
  {"s":"ball", "at":[1.5,0.52,1.35], "size":[0.35,0.35,0.35], "n":6, "color":"giallo", "glow":true, "mirror":"y"}]}
```

## An OBJ instead

`python3 piece.py mine.obj -o out.png`, with the same rules: metres, z up, front towards −y, feet on z = 0, the same weights. Colours come from the `.mtl` next to it (`Kd`) or from the vertices (`v x y z r g b`). Call a material like one of our colours (`tegola`, `calce*0.9`) and it takes that colour. Without colours it comes out in clay. Textures are ignored. 5 MB at most.

Blender usually exports with y up. Add `--yup` and the piece is stood up for you, or export with *Forward Axis: Y* and *Up Axis: Z*.
