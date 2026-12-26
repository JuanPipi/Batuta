// Your /buddy pet. Claude Code notes its name and kind in every conversation; nothing is asked or sent.
const NOTE = /^The user has a \/buddy pet, an? (.+?)(?: named (.+?))?, beside/;

const EMOJI = Object.fromEntries(`duck 🦆,duckling 🐥,chick 🐥,chicken 🐔,rooster 🐓,goose 🪿,swan 🦢,owl 🦉,penguin 🐧,parrot 🦜,flamingo 🦩,peacock 🦚,bird 🐦,robin 🐦,eagle 🦅,crow 🐦‍⬛,raven 🐦‍⬛,turkey 🦃,dodo 🦤,
cat 🐈,kitten 🐱,dog 🐕,puppy 🐶,wolf 🐺,fox 🦊,bear 🐻,polar bear 🐻‍❄️,panda 🐼,koala 🐨,tiger 🐯,lion 🦁,leopard 🐆,rabbit 🐰,bunny 🐰,hare 🐇,hamster 🐹,mouse 🐭,rat 🐀,squirrel 🐿️,chipmunk 🐿️,hedgehog 🦔,bat 🦇,sloth 🦥,otter 🦦,skunk 🦨,badger 🦡,beaver 🦫,capybara 🦫,raccoon 🦝,
goat 🐐,sheep 🐑,lamb 🐑,ram 🐏,llama 🦙,alpaca 🦙,deer 🦌,reindeer 🦌,moose 🫎,horse 🐴,pony 🐴,unicorn 🦄,cow 🐮,yak 🐂,bison 🦬,pig 🐷,boar 🐗,elephant 🐘,mammoth 🦣,hippo 🦛,rhino 🦏,giraffe 🦒,camel 🐫,kangaroo 🦘,monkey 🐒,gorilla 🦍,
frog 🐸,toad 🐸,turtle 🐢,tortoise 🐢,lizard 🦎,gecko 🦎,axolotl 🦎,crocodile 🐊,snake 🐍,dragon 🐉,dinosaur 🦕,seal 🦭,walrus 🦭,whale 🐳,narwhal 🐋,dolphin 🐬,fish 🐟,pufferfish 🐡,shark 🦈,octopus 🐙,squid 🦑,jellyfish 🪼,crab 🦀,lobster 🦞,shrimp 🦐,
snail 🐌,butterfly 🦋,moth 🦋,caterpillar 🐛,bug 🐛,ant 🐜,bee 🐝,beetle 🪲,ladybug 🐞,cricket 🦗,spider 🕷️,worm 🪱,ghost 👻,robot 🤖,alien 👽,snowman ⛄,yeti 🦍,cactus 🌵,mushroom 🍄,tree 🎄,snowflake ❄️,star ⭐,pumpkin 🎃,teapot 🫖`.split(/,\s*/).map(x => { const i = x.lastIndexOf(' '); return [x.slice(0, i), x.slice(i + 1)]; }));

// The most recent note wins, so a new pet replaces the old one.
function fromRows(rows) {
  for (const r of [...rows].reverse()) {
    const a = r.attachment; if (!a || a.type !== 'hook_additional_context') continue;
    for (const t of [].concat(a.content || [])) { const m = NOTE.exec(String(t)); if (m) return { kind: m[1].slice(0, 40), name: (m[2] || '').slice(0, 20) }; }
  }
  return null;
}

function emojiFor(kind) {
  const k = kind.toLowerCase();
  for (const w of [k, ...k.split(/[\s-]+/).reverse()]) if (Object.hasOwn(EMOJI, w)) return EMOJI[w];
  return '🐾';
}

// config.pet: false hides it; { name, kind, emoji } overrides what was found.
function choose(custom, found) {
  if (custom === false || !(custom || found)) return null;
  const p = { ...found, ...custom }, kind = String(p.kind || 'kettle').slice(0, 40), kettle = /\bkettle$/i.test(kind) && !p.emoji;
  return { name: String(p.name || kind).slice(0, 20), kettle, emoji: kettle ? '' : String(p.emoji || emojiFor(kind)).slice(0, 16) };
}

module.exports = { fromRows, choose };
