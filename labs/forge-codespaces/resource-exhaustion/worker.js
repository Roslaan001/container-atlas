const targetMb = Number(process.env.TARGET_MB ?? 384);
const chunkMb = 16;
const chunks = [];
let allocatedMb = 0;

console.log(`starting bounded memory burst; target=${targetMb}MiB`);
const timer = setInterval(() => {
	chunks.push(Buffer.alloc(chunkMb * 1024 * 1024, 1));
	allocatedMb += chunkMb;
	console.log(`working set payload=${allocatedMb}MiB`);
	if (allocatedMb >= targetMb) {
		clearInterval(timer);
		console.log('burst complete; holding allocation for inspection');
		setInterval(() => {}, 60_000);
	}
}, 250);
