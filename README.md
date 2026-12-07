# Switchback 11

Switchback 11 is a 45-second arcade dodger for the MFG Gambler’s Jam. Keep your hovercraft on the relay track until the timer runs out. You get three shields and five lanes.

Hold the throttle to wind the drive up from 1 to 11. As it climbs, the track and soundtrack get faster, and cells earn more points. At **11**, the pink blocks that would normally cost a shield become breakable for 175 points each. Striped barriers always cost a shield. Drive level 11 builds heat, and hitting 100% costs a shield and trips the throttle. Release Space to cool down and re-engage the drive.

The track changes on every run. Collect cells, break blocks, and finish with shields left to raise your personal best, which is saved in your browser when local storage is available.

## Controls

| Control | Action |
| --- | --- |
| **← / →** or **A / D** | Move one lane. Hold to keep moving. |
| **Space** | Hold to crank up. Release to slow down and cool. |
| **P** or **Esc** | Pause or resume. The game also pauses if the window loses focus. |
| **Sound** | Toggle the procedural soundtrack and sound effects. |
| **FX** | Toggle shake, sparks, and speed lines. Defaults to your system’s reduced-motion setting. |

Click **Run Again** after completing the relay or losing your last shield.

## Play locally

Open `index.html` from a fresh clone in a desktop browser. If you prefer a local server, run the following in the repository and visit [localhost:8000](http://localhost:8000).

```sh
python -m http.server 8000
```

The source is plain HTML, CSS, and JavaScript. Canvas draws the track and all gameplay graphics, and Web Audio synthesizes the beat and sound effects. There is no install step.

## Package for itch.io

Run the following in the repository to make an upload ZIP with `index.html` at its root.

```sh
python -m zipfile -c switchback-11-itch.zip index.html style.css game.js mark.svg
```

Create an itch.io project with **Kind of project** set to **HTML**. Upload the ZIP, enable **This file will be played in the browser**, and preview the project with a 1200 × 700 viewport or the fullscreen option. Publish the project when you’re ready to submit it to the jam. [itch.io HTML5 upload guide](https://itch.io/docs/creators/html5)
