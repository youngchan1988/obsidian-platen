/**
 * Procedural typewriter voices built from raw Web Audio primitives.
 * No audio assets: everything is filtered noise and damped sines.
 */

export interface StrikeOptions {
	/** Stereo position, -1 left … 1 right. */
	pan: number;
	/** Bandpass center frequency for the click noise. */
	freq: number;
	/** Peak click gain. */
	gain: number;
	/** Click decay time in seconds. */
	decay: number;
	/** Low sine "body" frequency. */
	thumpFreq: number;
	/** Low sine peak gain. */
	thumpGain: number;
}

export function makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
	const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < data.length; i++) {
		data[i] = Math.random() * 2 - 1;
	}
	return buffer;
}

function connectPanner(ctx: AudioContext, dest: AudioNode, pan: number): StereoPannerNode {
	const panner = ctx.createStereoPanner();
	panner.pan.value = pan;
	panner.connect(dest);
	return panner;
}

/** A key strike: filtered noise click plus a damped low body. */
export function playStrike(
	ctx: AudioContext,
	noise: AudioBuffer,
	dest: AudioNode,
	options: StrikeOptions,
): void {
	const t = ctx.currentTime;
	const panner = connectPanner(ctx, dest, options.pan);

	const src = ctx.createBufferSource();
	src.buffer = noise;
	src.playbackRate.value = 1 + (Math.random() * 0.16 - 0.08);
	const bp = ctx.createBiquadFilter();
	bp.type = 'bandpass';
	bp.frequency.value = options.freq;
	bp.Q.value = 1.1;
	const env = ctx.createGain();
	env.gain.setValueAtTime(0, t);
	env.gain.linearRampToValueAtTime(options.gain, t + 0.004);
	env.gain.exponentialRampToValueAtTime(0.0001, t + options.decay);
	src.connect(bp);
	bp.connect(env);
	env.connect(panner);
	src.start(t);
	src.stop(t + options.decay + 0.05);

	const osc = ctx.createOscillator();
	osc.type = 'sine';
	osc.frequency.setValueAtTime(options.thumpFreq, t);
	osc.frequency.exponentialRampToValueAtTime(options.thumpFreq * 0.6, t + 0.05);
	const thump = ctx.createGain();
	thump.gain.setValueAtTime(options.thumpGain, t);
	thump.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
	osc.connect(thump);
	thump.connect(panner);
	osc.start(t);
	osc.stop(t + 0.08);
}

/** The carriage-return bell: two damped partials ringing out. */
export function playDing(ctx: AudioContext, dest: AudioNode, pan: number): void {
	const t = ctx.currentTime;
	const panner = connectPanner(ctx, dest, pan);
	for (const [freq, gain] of [
		[2093, 0.28],
		[3136, 0.1],
	] as const) {
		const osc = ctx.createOscillator();
		osc.type = 'sine';
		osc.frequency.value = freq;
		const env = ctx.createGain();
		env.gain.setValueAtTime(gain, t);
		env.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
		osc.connect(env);
		env.connect(panner);
		osc.start(t);
		osc.stop(t + 1);
	}
}

/** Carriage return zip: a bandpass noise sweep, left to right. */
export function playZip(ctx: AudioContext, noise: AudioBuffer, dest: AudioNode): void {
	const t = ctx.currentTime;
	const panner = connectPanner(ctx, dest, 0.6);
	const src = ctx.createBufferSource();
	src.buffer = noise;
	const bp = ctx.createBiquadFilter();
	bp.type = 'bandpass';
	bp.Q.value = 2;
	bp.frequency.setValueAtTime(1600, t);
	bp.frequency.exponentialRampToValueAtTime(320, t + 0.14);
	const env = ctx.createGain();
	env.gain.setValueAtTime(0.0001, t);
	env.gain.linearRampToValueAtTime(0.22, t + 0.02);
	env.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
	src.connect(bp);
	bp.connect(env);
	env.connect(panner);
	src.start(t);
	src.stop(t + 0.2);
}
