import { smooth } from '../recovery.js';

export const STUCK_RANGE = 8; // degrees: moved less than this during MIN_STUCK_MS = finger is stuck
export const MIN_STUCK_MS = 150;
export const SNAP_DEG = 25; // degrees gained...
// The thumb's IP joint moves through a much smaller arc than the finger PIP joints (about 45° vs 85° in the
// simulated population), so a fixed 25° snap missed 70% of simulated thumb catches. The snap a catch needs is
// therefore SNAP_FRACTION of that finger's own range in the recording, never more than SNAP_DEG and never
// less than SNAP_MIN_DEG (so tracking jitter cannot pass as a snap).
export const SNAP_FRACTION = 0.5;
export const SNAP_MIN_DEG = 18;
export const SNAP_MS = 120; // ...within this time after being stuck = finger snapped open
export const FIST_LOOKBACK_MS = 1500; // look this far back for the bottom of the fist
export const ABOVE_FIST_DEG = 15; // a catch pause must sit at least this far above that bottom
export const SMOOTH_SAMPLES = 3; // ~0.1 s at 30 fps. A 10-sample window would blur the snap away.

export const OPEN_ANGLE = 150; // PIP angle above this = finger open
export const CLOSED_ANGLE = 120; // PIP angle below this = finger bent
export const START_MIN_ANGLE = 135; // the countdown starts once the middle finger reads at least this
export const OPEN_MARGIN = 12; // "open again" = within this many degrees of the person's own open hand
export const BEND_MARGIN = 30; // "bent" = at least this many degrees below the person's own open hand

// Fist lines for one finger, set from how straight that finger read during the countdown.
// Some hands never read above about 150-155° with the palm toward the camera (pilot: app 152°
// while a goniometer read the same finger as straight), so fixed lines missed real fists.
// The lines only ever get easier than the fixed ones, never stricter.
export function cycleLimits(openRef) {
  if (!Number.isFinite(openRef)) return { open: OPEN_ANGLE, closed: CLOSED_ANGLE };
  return { open: Math.min(OPEN_ANGLE, openRef - OPEN_MARGIN), closed: Math.min(CLOSED_ANGLE, openRef - BEND_MARGIN) };
}

// samples: [{ t: ms, angle: degrees }, ...] for one finger
// Checks a whole time window instead of two frames, because the model wobbles a few degrees every frame.
// Range of motion in this recording: 95th minus 5th percentile, so single outlier frames do not count.
export function snapNeeded(samples) {
  const a=samples.map(s=>s.angle).filter(Number.isFinite).sort((p,q)=>p-q);
  if(a.length<10)return SNAP_DEG;
  const range=a[Math.floor(a.length*.95)]-a[Math.floor(a.length*.05)];
  return Math.min(SNAP_DEG,Math.max(SNAP_MIN_DEG,SNAP_FRACTION*range));
}

export function findCatches(samples) {
  const catches=[];
  const snapDeg=snapNeeded(samples);
  let lastStuck=null, start=0, lastEvent=-Infinity;
  for(let i=0;i<samples.length;i++){
    const now=samples[i];
    if(!Number.isFinite(now.angle)||!Number.isFinite(now.t)) { lastStuck=null;start=i+1;continue; }
    if(i>0&&(now.t<=samples[i-1].t||now.t-samples[i-1].t>100)){lastStuck=null;start=i;}
    while(start<i && now.t-samples[start+1].t>=MIN_STUCK_MS)start++;
    if(now.t-samples[start].t>=MIN_STUCK_MS){
      const window=samples.slice(start,i+1).map(s=>s.angle);
      const lo=Math.min(...window),hi=Math.max(...window),mid=(lo+hi)/2;
      // The pause must be on the way OUT of a fist, not the fist itself. Pilot P01: thumb and
      // little finger fists read 100-130°, inside the mid-bend range, so every held fist
      // followed by a quick opening was counted as a catch.
      let bottom=lo;
      for(let j=start-1;j>=0&&samples[start].t-samples[j].t<=FIST_LOOKBACK_MS;j--)if(Number.isFinite(samples[j].angle))bottom=Math.min(bottom,samples[j].angle);
      if(hi-lo<STUCK_RANGE&&mid>100&&mid<165&&mid-bottom>=ABOVE_FIST_DEG)lastStuck={t:now.t,angle:mid,pauseMs:now.t-samples[start].t};
    }
    if(lastStuck&&now.t>lastStuck.t&&now.t-lastStuck.t<=SNAP_MS){
      const gained=now.angle-lastStuck.angle;
      // Do not treat a one-frame spike that immediately reverses as an event.
      const next=samples[i+1];
      const confirmed=next&&next.t>now.t&&next.t-now.t<=100&&next.angle>=lastStuck.angle+snapDeg*.8;
      if(gained>=snapDeg&&confirmed&&now.t-lastEvent>=350){
        catches.push({t:now.t,angle:lastStuck.angle,pauseMs:lastStuck.pauseMs,deltaDeg:gained,snapMs:now.t-lastStuck.t,speed:gained/((now.t-lastStuck.t)/1000)});
        lastEvent=now.t;lastStuck=null;
      }
    }else if(lastStuck&&now.t-lastStuck.t>SNAP_MS)lastStuck=null;
  }
  return catches;
}

// One cycle = finger goes from bent (below the closed line) back to open (above the open line).
// Two limits instead of one so wobbling around a single limit is not counted many times.
export function countCycles(angles, limits = cycleLimits()) {
  let bent = false;
  let cycles = 0;
  for (const a of angles) {
    if (!bent && a < limits.closed) bent = true;
    else if (bent && a > limits.open) {
      bent = false;
      cycles++;
    }
  }
  return cycles;
}

// times: ms, rawAngles: degrees for ONE finger
export function summarizeFinger(times, rawAngles, limits = cycleLimits()) {
  if (times.length < 2) return { cycles: 0, catches: [], rangeDeg: 0, maxOpenSpeed: 0, maxAngle: NaN, minAngle: NaN, smoothed: rawAngles };
  const angles = smooth(rawAngles, SMOOTH_SAMPLES);
  const samples = times.map((t, i) => ({ t, angle: angles[i] }));

  let maxOpenSpeed = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = (samples[i].t - samples[i - 1].t) / 1000;
    if (dt <= 0) continue;
    const opening = (samples[i].angle - samples[i - 1].angle) / dt; // positive = straightening
    if (opening > maxOpenSpeed) maxOpenSpeed = opening;
  }

  return {
    cycles: countCycles(angles, limits),
    catches: findCatches(samples),
    rangeDeg: Math.max(...angles) - Math.min(...angles),
    maxAngle: Math.max(...angles), // how straight it got (trigger finger grade III/IV if low)
    minAngle: Math.min(...angles), // how far it bent (grade IIIB if high)
    maxOpenSpeed,
    smoothed: angles,
  };
}

