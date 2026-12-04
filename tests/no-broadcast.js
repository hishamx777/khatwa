// قبل ما session.js يتحمّل: من غير BroadcastChannel في Node (القناة بتعلّق العملية ومش محتاجينها هنا)
globalThis.BroadcastChannel = undefined;
