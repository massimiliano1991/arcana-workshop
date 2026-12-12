> **Closed since 12 December 2026.** This is here for the two people who already have a promise. One thing to know before you measure yourself against our mine: it fails its own test. At 24 pixels nobody could say what it was.

# How to draw a piece that lives

**The bar.** On the map a house is about 12 pixels wide and a truck 24, on grass, next to a hundred others. A stranger must name it at first glance, and like it. Close up it has one or two things that only somebody who loves that object would have put there: the washing on the line, a ladder left against the wall, a straw hat on the tractor's seat.

**Start in three minutes.** Save the house at the bottom of this page as `yours.json`, then:

```
python3 piece.py yours.json -o out.png              # look at it (no pictures? use --text)
python3 piece.py yours.json --clay -o clay.png      # the same, all in one colour
python3 piece.py yours.json --check --kind house    # anything to repair?
```

**Before the numbers**, look at the real thing: photos, a toy, your own window. Write down the three things that make it that thing and no other (a windmill: the sails, the tapering tower, the cap). Those get big, 1.3 to 2 times their real size. Everything else gets small or disappears. You look from 48° above: roofs, decks, loads and tree tops are what people see.

**Two tests, at every round.** Close up, the clay: if you can't tell what it is, colour won't save it. From afar, the 24 pixels: two or three patches, and that's all.

## What the good ones do

In % of the long side (on a 10 m house, 1% is 10 cm). L\* is lightness, 0 to 100: the table is in `CONTRACT.md`.

1. **From afar you read patches.** One light wall in one piece, at least half as wide as the house. The roof is a single patch: 3 to 6 points of L\* between one strip and the next, never more than 8 (`tegola` beside `tegola*1.2`, not `*0.7` beside `*1.4`). Wall and roof 25 to 30 points apart or more: `calce` stands out, `ocra` much less. Dark patches few and big.
2. **No big face stays whole.** One flat plane in one colour is what looks like geometry. Cut a roof into strips about 1.5 m wide, each 5 cm higher or lower than the next: the step and its shadow do the work. The same for decks, truck beds, fields and yards.
3. **Every mass has an edge, thick and lighter.** It's the line that draws the thing. Roof edge 8%, plinth 6 to 10% high and 2% out, corner stones 8%, the lip of a truck bed 4%.
4. **No stickers.** Windows, doors and signs have thickness: at least 4%.
5. **Several bodies, one in command.** A big mass, a second one half as big, a small tall one (a turret, a chimney with a head 15 to 20% wide). Three equal bodies are a heap.
6. **Big and few.** A door 20 to 25% wide and 30% high. Windows 13 to 16% by 16 to 20%, two on a wall, not five.
7. **Feet.** Nothing meets the grass in a straight line: a plinth, two steps, a barrel, a crate.
8. **Vehicles are stubby**: 2 to 2.2 times as long as they are wide. Wheels 18 to 21% of the length across and 9 to 12% thick, with a light hub and a mudguard that sticks out. Ships too, and almost as tall as they are long. A loose load is a smooth heap: `{"s":"lathe", "size":[4,2.4,1.2], "pts":[[0.55,0],[0.4,0.35],[0.18,0.82],[0,1]]}`.
9. **Edges are bevelled**, 2 to 4% wide: a quarter of them on a house, half or more on a vehicle. Use `"top":0.95`, or one more point at the corners of a `side` or a `plan`.
10. **A tree's crown** is two or three masses: the lowest wide and dark, the top narrow and light, 25 points of L\* from foot to tip (`foglia*0.5`, `foglia`, `foglia*1.7`). Flat faces are fine.

**Roof pitch**: 22 to 26° shows both slopes and the ridge. At 37° you see a lid.

**The family.** One country: Mediterranean, middle of the twentieth century, warm, a little worn. Quiet light walls, warm roofs and loads. No real flags, brands or emblems, no modern glass, no containers, no fantasy. Nothing perfectly even: a crooked chimney, one shutter closed.

**Then do it again**, four or five times, with one question each time: *which part still looks like a box?* Change that one. Turn it too (`--turn 0`, `--turn 180`): on the map houses face every way.

## A house to start from

It passes the checks, and it's still too even. Give it a second body, something at its feet, and a reason to be there.

```json
{"name":"my_house", "about":"a small house to start from",
 "parts":[
  {"s":"box", "at":[0,0,0], "size":[9.6,6.4,0.7], "color":"pietra"},
  {"s":"side", "at":[0,0,0], "size":[0,9.2,0], "rot":90, "color":"calce", "pts":[[-3,0],[3,0],[3,6],[0,7.38],[-3,6]]},
  {"s":"gable", "at":[-3.75,0,5.91], "size":[1.5,7.1,1.63], "color":"tegola*1.2", "repeat":[3,3,0,0]},
  {"s":"gable", "at":[-2.25,0,5.86], "size":[1.5,7,1.61], "color":"tegola", "repeat":[3,3,0,0]},
  {"s":"side", "at":[-4.6,0,5.55], "size":[0,0.8,0], "rot":90, "color":"tegola*1.3", "mirror":"x", "pts":[[-3.65,0],[0,1.68],[3.65,0],[3.65,0.5],[0,2.18],[-3.65,0.5]]},
  {"s":"box", "at":[2.7,-3,3.2], "size":[2,0.6,1.7], "color":"persiana", "mirror":"x"},
  {"s":"box", "at":[2.7,-3.35,3.3], "size":[1,0,1.5], "color":"finestra*0.6", "mirror":"x"},
  {"s":"box", "at":[0,-3.05,0.3], "size":[2.2,0.6,2.9], "color":"porta"},
  {"s":"box", "at":[0,-3.6,0], "size":[2.9,1.2,0.35], "color":"pietra*1.3"},
  {"s":"box", "at":[2.4,1,6], "size":[1.1,1.1,2.6], "color":"calce"},
  {"s":"hip", "at":[2.4,1,8.6], "size":[1.9,1.9,0.7], "color":"tegola*1.2"}]}
```

**What to bring**: the `.json` (or an `.obj` with its `.mtl`) that passes `--check`, one line on what it is, and the name you want on it.
