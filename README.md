# Ichnos

Can you figure out what someone is watching just by tracking their eyes?

I wanted to see how far I could get with a MacBook camera, so I built a system that works backwards from my eye movements to predict which video I'm watching.

## How it works

For each video, I use a pretrained visual attention model called [UNISAL](https://github.com/rdroste/unisal) to predict which parts of the screen someone is most likely to look at.

I then use MediaPipe to track my eyes through my webcam and estimate where I'm looking on the screen.

The interesting part is timing. If I look at the bottom left of the screen, that alone doesn't tell you much. If I look there right as something enters the frame and follow it across the screen, that gives you a lot more information.

The algorithm compares those movements against the attention maps for each video and ranks the most likely matches.

## What I learned

Getting a webcam to consistently estimate where someone is looking was harder than I expected. Small changes in head position could shift the estimate enough to throw off an entire prediction.

A lot of the work ended up being around calibration, accounting for tracking errors and figuring out how much weight to give different eye movements.

## Try it without a webcam

From the project folder, run this with Node.js 24.

```sh
node tests/matcher.mjs
```

The [example](tests/matcher.mjs) creates 20 versions of the same moving dot. Each one starts at a different point in its path. It simulates someone following the dot and asks the [matcher](web/recenter.js) which version they watched. It also checks what happens when there’s no gaze data.

## Run the webcam version

Download the videos and camera model, then build the attention maps locally. Use Chrome, Python 3.13 and FFmpeg with libx264. Run the commands from the project folder.

1. Extract `vision_bundle.mjs` and the `wasm` folder from [MediaPipe Tasks Vision 0.10.32](https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.32.tgz) into `web/models/`. Save [Face Landmarker](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) there as `face_landmarker.task`.
2. Extract the [UNISAL source and weights](https://github.com/rdroste/unisal/tree/7f8ca1a7ecb3dbc1bf7fca837cb6186a85ac27d9) into `work/unisal/unisal-master/` so it contains `unisal/` and `training_runs/`. Install PyTorch, NumPy and SciPy with `python3 -m pip install torch==2.14.0 numpy scipy`.
3. Download each `media` URL in the [clip list](web/five-films.js) to `work/five/raw/<key>.webm`. For example, save the first clip as `work/five/raw/bi3.webm`. The list includes source links, credits and licenses.
4. Build the maps once, then start the local server.

```sh
python3 tools/make_heatmaps.py --v5
python3 tools/motion.py --v5
python3 server.py
```

Open [Ichnos](http://127.0.0.1:8764/?v5), allow camera access and follow the calibration dots. For later sessions, just start the server again.

## Tech stack

Python, JavaScript, PyTorch, MediaPipe, UNISAL and FFmpeg.

All webcam processing runs locally in the browser.
