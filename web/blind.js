export {films} from './blind-films.js'

export const intro=`<div>
  <div class="kicker">Blind test · V5</div>
  <h1>20 new clips.<br><span>One viewing.</span></h1>
  <p class="intro">Watch naturally. Ichnos will show its guesses after all 20 videos. No previews or scores during the test.</p>
  <div class="facts"><span><strong>20 clips</strong>18 seconds each</span><span><strong>3 breaks</strong>Every 5 clips</span><span><strong>5% chance</strong>1 in 20</span></div>
</div><div class="panel">
  <h2>Before you start</h2>
  <p>Maximize the window and keep your head comfortable and still. Calibrate now and recalibrate at a break if you move.</p>
  <p>Escape ends the test. An unfinished test shows no answers and saves no results. If you restart, some clips will be familiar.</p>
  <label class="opt"><input type="checkbox" id="replay"><span>Enable local gaze export
    <small>Keep gaze coordinates in memory for an optional private download at the end. Only scores and tracking summaries go into history.</small></span></label>
  <button class="primary wide" id="begin" disabled>Loading test…</button>
  <div class="note">Camera images stay on this Mac.</div>
</div>`
