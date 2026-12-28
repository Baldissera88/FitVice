// Exercise library, split builder and progression. Pure: no DOM, no storage.

export const MUSCLES = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core'];

export const MUSCLE_NAMES = {
  chest: 'Bryst', back: 'Ryg', shoulders: 'Skuldre', biceps: 'Biceps', triceps: 'Triceps',
  quads: 'Forlår', hamstrings: 'Baglår', glutes: 'Balder', calves: 'Lægge', core: 'Mave og core',
};

export const PLACES = { gym: 'Fitnesscenter', homeGear: 'Hjemme med udstyr', bodyweight: 'Kun kropsvægt', running: 'Løb/udendørs' };

export const GEAR_NAMES = {
  dumbbells: 'Håndvægte', barbell: 'Vægtstang', bench: 'Bænk',
  pullupBar: 'Pull-up-stang', bands: 'Træningselastikker', kettlebell: 'Kettlebell',
};

const ALL_GEAR = ['gym', ...Object.keys(GEAR_NAMES)];

// Within each group the preferred exercise comes first.
// Row: id | name | muscle | secondary | pattern | needs | c(ompound) or i(solation) | cue | flags
const G = 'gym', D = 'dumbbells', B = 'barbell', N = 'bench', U = 'pullupBar', E = 'bands', K = 'kettlebell';
const ROWS = [
  // Chest
  ['bench-press', 'Bænkpres', 'chest', 'triceps shoulders', 'push-h', [B, N], 'c', 'Saml skulderbladene, hold fødderne i gulvet og sænk stangen til nederst på brystet.'],
  ['incline-db-press', 'Skrå håndvægtpres', 'chest', 'shoulders triceps', 'push-h', [D, N], 'c', 'Bænken på ca. 30 grader. Pres op og let indad uden at klaske vægtene sammen.'],
  ['db-bench-press', 'Håndvægtpres på bænk', 'chest', 'triceps shoulders', 'push-h', [D, N], 'c', 'Albuerne ca. 45 grader ud fra kroppen, sænk til du mærker stræk i brystet.'],
  ['chest-press-machine', 'Chest press i maskine', 'chest', 'triceps', 'push-h', [G], 'c', 'Indstil sædet så håndtagene sidder midt på brystet.'],
  ['floor-press', 'Floor press med håndvægte', 'chest', 'triceps', 'push-h', [D], 'c', 'Lad overarmene røre gulvet blødt, hold en kort pause og pres op.'],
  ['band-press', 'Brystpres med elastik', 'chest', 'triceps', 'push-h', [E], 'c', 'Sæt elastikken bag ryggen og pres lige frem uden at løfte skuldrene.'],
  ['push-up', 'Armbøjninger', 'chest', 'triceps core', 'push-h', [], 'c', 'Spænd mave og balder, så kroppen er en lige linje fra hoved til hæl.', { harder: 'decline-push-up' }],
  ['decline-push-up', 'Armbøjninger med hævede fødder', 'chest', 'shoulders triceps', 'push-h', [], 'c', 'Fødderne på en stol eller sofa. Sænk brystet helt ned.', { harder: 'archer-push-up' }],
  ['archer-push-up', 'Archer push-up', 'chest', 'triceps core', 'push-h', [], 'c', 'Bred håndstilling, flyt vægten over på én arm ad gangen.'],
  ['cable-fly', 'Cable fly', 'chest', 'shoulders', 'isolation', [G], 'i', 'Let bøjede albuer, før hænderne sammen i en bue og klem i brystet.'],
  ['db-fly', 'Flyes med håndvægte', 'chest', 'shoulders', 'isolation', [D, N], 'i', 'Sænk kontrolleret og stop, når overarmen er på niveau med brystet.'],
  ['band-fly', 'Flyes med elastik', 'chest', 'shoulders', 'isolation', [E], 'i', 'Fastgør elastikken bag dig og før hænderne sammen foran brystet.'],
  ['squeeze-push-up', 'Smalle armbøjninger med klem', 'chest', 'triceps', 'isolation', [], 'i', 'Pres håndfladerne ind mod hinanden gennem gulvet, mens du går op.'],
  // Back
  ['pull-up', 'Pull-up', 'back', 'biceps', 'pull-v', [U], 'c', 'Start fra strakte arme og træk albuerne ned mod hofterne.'],
  ['lat-pulldown', 'Lat pulldown', 'back', 'biceps', 'pull-v', [G], 'c', 'Træk stangen til øverst på brystet uden at svinge overkroppen.'],
  ['band-pulldown', 'Lat-træk med elastik', 'back', 'biceps', 'pull-v', [E], 'c', 'Fastgør elastikken højt og træk albuerne ned langs siderne.'],
  ['chin-up', 'Chin-up', 'back', 'biceps', 'pull-v', [U], 'c', 'Håndfladerne mod dig selv. Brystet op mod stangen.'],
  ['towel-pulldown', 'Liggende lat-træk med håndklæde', 'back', 'biceps shoulders', 'pull-v', [], 'c', 'Lig på maven, træk håndklædet stramt og før albuerne ned mod siden. Hold 1 sekund.'],
  ['barbell-row', 'Roning med vægtstang', 'back', 'biceps hamstrings', 'pull-h', [B], 'c', 'Flad ryg, bøj i hoften og træk stangen mod navlen.'],
  ['cable-row', 'Siddende kabelroning', 'back', 'biceps', 'pull-h', [G], 'c', 'Sid rank og start trækket med skulderbladene.'],
  ['db-row', 'Enarms håndvægtroning', 'back', 'biceps', 'pull-h', [D], 'c', 'Støt med den frie hånd og træk albuen mod hoften.'],
  ['machine-row', 'Roning i maskine med bryststøtte', 'back', 'biceps', 'pull-h', [G], 'c', 'Hold brystet mod puden hele vejen.'],
  ['kb-row', 'Kettlebell-roning', 'back', 'biceps', 'pull-h', [K], 'c', 'Flad ryg, træk kuglen mod hoften og sænk roligt.'],
  ['band-row', 'Roning med elastik', 'back', 'biceps', 'pull-h', [E], 'c', 'Sæt elastikken om fødderne og træk albuerne tæt forbi kroppen.'],
  ['inverted-row', 'Omvendt roning under bord', 'back', 'biceps core', 'pull-h', [], 'c', 'Brug et solidt bord, der ikke kan tippe. Træk brystet op til kanten.', { harder: 'feet-inverted-row' }],
  ['feet-inverted-row', 'Omvendt roning med strakte ben', 'back', 'biceps core', 'pull-h', [], 'c', 'Strakte ben og stiv krop under et solidt bord.'],
  ['straight-arm-pulldown', 'Pulldown med strakte arme', 'back', 'core', 'isolation', [G], 'i', 'Næsten strakte arme, før stangen ned til lårene med ryggen.'],
  ['db-pullover', 'Pullover med håndvægt', 'back', 'chest', 'isolation', [D, N], 'i', 'Sænk vægten bag hovedet, til du mærker stræk i siden af ryggen.'],
  ['superman', 'Superman med træk', 'back', 'glutes', 'isolation', [], 'i', 'Løft bryst og arme let fra gulvet og træk albuerne til siden.'],
  // Shoulders
  ['overhead-press', 'Stående skulderpres med stang', 'shoulders', 'triceps core', 'push-v', [B], 'c', 'Spænd balder og mave, og pres stangen lodret op tæt forbi ansigtet.'],
  ['db-shoulder-press', 'Skulderpres med håndvægte', 'shoulders', 'triceps', 'push-v', [D], 'c', 'Underarmene lodrette. Undgå at svaje i lænden.'],
  ['machine-shoulder-press', 'Skulderpres i maskine', 'shoulders', 'triceps', 'push-v', [G], 'c', 'Indstil sædet så du starter i skulderhøjde.'],
  ['kb-press', 'Kettlebell-pres', 'shoulders', 'triceps core', 'push-v', [K], 'c', 'Lige håndled og pres op uden at læne dig til siden.'],
  ['band-shoulder-press', 'Skulderpres med elastik', 'shoulders', 'triceps', 'push-v', [E], 'c', 'Stå på elastikken og pres lige op.'],
  ['pike-push-up', 'Pike push-up', 'shoulders', 'triceps', 'push-v', [], 'c', 'Hofterne højt, sænk issen mod gulvet foran hænderne.', { harder: 'elevated-pike-push-up' }],
  ['elevated-pike-push-up', 'Pike push-up med hævede fødder', 'shoulders', 'triceps', 'push-v', [], 'c', 'Fødderne på en stol, overkroppen så lodret som muligt.'],
  ['db-lateral-raise', 'Sidehæv med håndvægte', 'shoulders', '', 'isolation', [D], 'i', 'Løft albuerne til skulderhøjde uden sving.'],
  ['cable-lateral-raise', 'Sidehæv i kabel', 'shoulders', '', 'isolation', [G], 'i', 'Før armen ud til siden med let bøjet albue.'],
  ['band-lateral-raise', 'Sidehæv med elastik', 'shoulders', '', 'isolation', [E], 'i', 'Stå på elastikken og løft til skulderhøjde.'],
  ['face-pull', 'Face pull', 'shoulders', 'back', 'isolation', [G], 'i', 'Træk rebet mod panden med høje albuer.', { rear: true }],
  ['band-pull-apart', 'Pull-apart med elastik', 'shoulders', 'back', 'isolation', [E], 'i', 'Strakte arme, træk elastikken ud til brystet.', { rear: true }],
  ['db-rear-fly', 'Omvendte flyes med håndvægte', 'shoulders', 'back', 'isolation', [D], 'i', 'Bøj i hoften og løft vægtene ud til siden.', { rear: true }],
  ['prone-ytw', 'Y-T-W liggende', 'shoulders', 'back', 'isolation', [], 'i', 'Lig på maven og form Y, T og W med armene. Tommelfingrene op.', { rear: true }],
  // Biceps
  ['barbell-curl', 'Biceps curl med stang', 'biceps', '', 'isolation', [B], 'i', 'Albuerne ind til kroppen, sænk helt ned.'],
  ['db-curl', 'Biceps curl med håndvægte', 'biceps', '', 'isolation', [D], 'i', 'Drej håndfladen opad på vej op, og undgå sving.'],
  ['cable-curl', 'Curl i kabel', 'biceps', '', 'isolation', [G], 'i', 'Hold albuerne stille og klem i toppen.'],
  ['hammer-curl', 'Hammer curl', 'biceps', '', 'isolation', [D], 'i', 'Håndfladerne mod hinanden hele vejen.'],
  ['incline-curl', 'Curl på skrå bænk', 'biceps', '', 'isolation', [D, N], 'i', 'Lad armene hænge bag kroppen og curl uden at flytte albuen.'],
  ['band-curl', 'Curl med elastik', 'biceps', '', 'isolation', [E], 'i', 'Stå på elastikken og hold albuerne ved siden.'],
  ['towel-curl', 'Curl med håndklæde under foden', 'biceps', '', 'isolation', [], 'i', 'Træd på håndklædet og træk opad, mens benet giver modstand.'],
  // Triceps
  ['cable-pushdown', 'Pushdown i kabel', 'triceps', '', 'isolation', [G], 'i', 'Albuerne låst ved siden, stræk helt ud.'],
  ['skull-crusher', 'Liggende triceps extension', 'triceps', '', 'isolation', [B, N], 'i', 'Bøj kun i albuen og sænk mod panden med kontrol.'],
  ['db-overhead-ext', 'Triceps extension over hovedet', 'triceps', '', 'isolation', [D], 'i', 'Hold overarmene tæt ved ørerne.'],
  ['band-pushdown', 'Pushdown med elastik', 'triceps', '', 'isolation', [E], 'i', 'Fastgør elastikken højt og pres ned til strakte arme.'],
  ['diamond-push-up', 'Diamant-armbøjninger', 'triceps', 'chest', 'isolation', [], 'i', 'Hænderne tæt sammen under brystet, albuerne tæt ind.'],
  ['bench-dip', 'Dips på stol', 'triceps', 'chest shoulders', 'isolation', [], 'i', 'Brug en stabil stol, sænk til ca. 90 grader i albuen.'],
  // Quads
  ['back-squat', 'Squat med vægtstang', 'quads', 'glutes core', 'squat', [B], 'c', 'Spænd i maven, knæene følger tæerne, og gå så dybt du kan med flad ryg.'],
  ['leg-press', 'Benpres', 'quads', 'glutes', 'squat', [G], 'c', 'Lænden bliver mod ryglænet. Lås ikke knæene hårdt.'],
  ['hack-squat', 'Hack squat i maskine', 'quads', 'glutes', 'squat', [G], 'c', 'Fødderne lidt fremme på pladen og rolig sænkning.'],
  ['goblet-squat', 'Goblet squat', 'quads', 'glutes core', 'squat', [D], 'c', 'Hold vægten tæt mod brystet og sæt dig ned mellem hælene.'],
  ['kb-goblet-squat', 'Goblet squat med kettlebell', 'quads', 'glutes core', 'squat', [K], 'c', 'Hold kuglen ved brystet, albuerne inden for knæene.'],
  ['band-squat', 'Squat med elastik', 'quads', 'glutes', 'squat', [E], 'c', 'Stå på elastikken og hold den ved skuldrene.'],
  ['air-squat', 'Squat med kropsvægt', 'quads', 'glutes', 'squat', [], 'c', 'Sænk på 3 sekunder, hold 1 sekund i bunden.', { harder: 'split-squat' }],
  ['split-squat', 'Split squat', 'quads', 'glutes', 'squat', [], 'c', 'Lang stående stilling, sænk bageste knæ næsten til gulvet. Tæl pr. ben.', { harder: 'bulgarian-squat' }],
  ['bulgarian-squat', 'Bulgarsk split squat', 'quads', 'glutes', 'squat', [], 'c', 'Bageste fod på en stol eller sofa. Tæl pr. ben.'],
  ['walking-lunge', 'Gående lunges med håndvægte', 'quads', 'glutes hamstrings', 'lunge', [D], 'c', 'Lange skridt og rank overkrop. Tæl pr. ben.'],
  ['reverse-lunge', 'Baglæns lunges', 'quads', 'glutes', 'lunge', [], 'c', 'Træd bagud og pres op gennem forreste hæl. Tæl pr. ben.'],
  ['leg-extension', 'Leg extension', 'quads', '', 'isolation', [G], 'i', 'Stræk helt ud og sænk langsomt.'],
  ['band-leg-extension', 'Leg extension med elastik', 'quads', '', 'isolation', [E], 'i', 'Sid på en stol med elastikken om anklen.'],
  ['wall-sit', 'Wall sit', 'quads', 'glutes', 'isolation', [], 'i', 'Ryggen mod væggen, lårene vandrette. Hold stillingen.', { timed: true }],
  // Hamstrings
  ['deadlift', 'Dødløft', 'hamstrings', 'glutes back', 'hinge', [B], 'c', 'Stangen over midtfoden, flad ryg, og pres gulvet væk.'],
  ['romanian-deadlift', 'Rumænsk dødløft', 'hamstrings', 'glutes back', 'hinge', [B], 'c', 'Skub hofterne bagud med let bøjede knæ, stangen glider langs benene.'],
  ['db-rdl', 'Rumænsk dødløft med håndvægte', 'hamstrings', 'glutes', 'hinge', [D], 'c', 'Mærk strækket i baglåret, og stop før ryggen runder.'],
  ['kb-deadlift', 'Dødløft med kettlebell', 'hamstrings', 'glutes', 'hinge', [K], 'c', 'Kuglen mellem anklerne, rejs dig ved at skubbe hoften frem.'],
  ['band-good-morning', 'Good morning med elastik', 'hamstrings', 'glutes', 'hinge', [E], 'c', 'Elastik under fødder og over nakken, bøj i hoften.'],
  ['single-leg-rdl', 'Etbens dødløft', 'hamstrings', 'glutes core', 'hinge', [], 'c', 'Hold hofterne lige og ræk hælen langt bagud. Tæl pr. ben.', { harder: 'nordic-curl' }],
  ['nordic-curl', 'Nordic curl', 'hamstrings', '', 'hinge', [], 'c', 'Lås anklerne under noget solidt, fald så langsomt du kan og tag fra med hænderne.'],
  ['leg-curl', 'Leg curl', 'hamstrings', '', 'isolation', [G], 'i', 'Hold hoften mod puden og træk hælene helt ind.'],
  ['band-leg-curl', 'Leg curl med elastik', 'hamstrings', '', 'isolation', [E], 'i', 'Lig på maven med elastikken om anklerne.'],
  ['slider-curl', 'Liggende leg curl på håndklæde', 'hamstrings', 'glutes', 'isolation', [], 'i', 'Hælene på et håndklæde på glat gulv, hofterne løftet, træk ind og ud.'],
  // Glutes
  ['hip-thrust', 'Hip thrust med stang', 'glutes', 'hamstrings', 'hinge', [B, N], 'c', 'Skulderbladene på bænken, hagen ned, og klem i toppen.'],
  ['db-hip-thrust', 'Hip thrust med håndvægt', 'glutes', 'hamstrings', 'hinge', [D], 'c', 'Vægten på hoften, pres gennem hælene.'],
  ['kb-swing', 'Kettlebell swing', 'glutes', 'hamstrings core', 'hinge', [K], 'c', 'Kraften kommer fra hoften, armene styrer kun kuglen.'],
  ['glute-bridge', 'Hofteløft', 'glutes', 'hamstrings', 'hinge', [], 'c', 'Klem ballerne i toppen i 2 sekunder.', { harder: 'single-leg-bridge' }],
  ['single-leg-bridge', 'Etbens hofteløft', 'glutes', 'hamstrings core', 'hinge', [], 'c', 'Hold bækkenet vandret. Tæl pr. ben.'],
  ['step-up', 'Step-up med håndvægte', 'glutes', 'quads', 'lunge', [D], 'c', 'Pres op med benet på kassen, ikke med det nederste.'],
  ['bw-step-up', 'Step-up på stol eller trappe', 'glutes', 'quads', 'lunge', [], 'c', 'Brug et stabilt trin og kontroller vejen ned. Tæl pr. ben.'],
  ['cable-kickback', 'Kickback i kabel', 'glutes', '', 'isolation', [G], 'i', 'Stræk hoften bagud uden at svaje i lænden.'],
  ['band-walk', 'Sidegang med elastik', 'glutes', '', 'isolation', [E], 'i', 'Elastik over knæene, små skridt og spænding hele vejen.'],
  ['donkey-kick', 'Donkey kicks', 'glutes', 'core', 'isolation', [], 'i', 'På alle fire, løft hælen mod loftet. Tæl pr. ben.'],
  // Calves
  ['standing-calf-machine', 'Stående lægpres i maskine', 'calves', '', 'isolation', [G], 'i', 'Fuldt stræk i bunden og pause i toppen.'],
  ['db-calf-raise', 'Tåhævninger med håndvægte', 'calves', '', 'isolation', [D], 'i', 'Stå på et trin og brug hele bevægelsen.'],
  ['calf-raise', 'Etbens tåhævninger', 'calves', '', 'isolation', [], 'i', 'Stå på et trin, langsomt ned, højt op. Tæl pr. ben.'],
  // Core
  ['cable-crunch', 'Cable crunch', 'core', '', 'core', [G], 'i', 'Rul overkroppen sammen, hofterne bliver stille.'],
  ['hanging-knee-raise', 'Hængende knæløft', 'core', '', 'core', [U], 'i', 'Tip bækkenet op, og undgå at svinge.'],
  ['plank', 'Planke', 'core', 'shoulders', 'core', [], 'i', 'Albuerne under skuldrene, spænd mave og balder.', { timed: true }],
  ['dead-bug', 'Dead bug', 'core', '', 'core', [], 'i', 'Lænden mod gulvet, mens du strækker modsat arm og ben.'],
  ['side-plank', 'Sideplanke', 'core', '', 'core', [], 'i', 'Lige linje fra skulder til ankel. Tiden gælder hver side.', { timed: true }],
  ['hollow-hold', 'Hollow hold', 'core', '', 'core', [], 'i', 'Lænden presset ned, arme og ben lige over gulvet.', { timed: true }],
  ['pallof-press', 'Pallof press med elastik', 'core', '', 'core', [E], 'i', 'Pres hænderne frem og modstå vridningen. Tæl pr. side.'],
  ['farmer-walk', 'Farmer’s walk', 'core', 'back', 'carry', [D], 'c', 'Tunge vægte, rank ryg og korte skridt. Gå i den angivne tid.', { timed: true }],
  // Mobility (easy days)
  ['worlds-greatest', 'Dyb lunge med rotation', 'hamstrings', 'glutes', 'core', [], 'i', 'Lang lunge, hånden i gulvet, og drej brystet op mod loftet. Skift side.', { mobility: true, timed: true }],
  ['cat-cow', 'Kat og ko', 'back', 'core', 'core', [], 'i', 'Rund og svaj ryggen roligt i takt med vejrtrækningen.', { mobility: true, timed: true }],
  ['hip-flexor-stretch', 'Hoftebøjerstræk', 'quads', 'glutes', 'core', [], 'i', 'Knælende, tip bækkenet frem og hold. Skift side.', { mobility: true, timed: true }],
  ['chest-opener', 'Brystkasseåbner på gulvet', 'chest', 'shoulders', 'core', [], 'i', 'Lig på siden og før den øverste arm i en stor bue bagud.', { mobility: true, timed: true }],
];

export const EXERCISES = ROWS.map(([id, name, muscle, secondary, pattern, needs, type, cue, flags]) => ({
  id, name, muscle, secondary: secondary ? secondary.split(' ') : [], pattern, needs,
  compound: type === 'c', cue, ...(flags || {}),
}));

const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
export const exerciseById = (id) => BY_ID.get(id);

/** How an exercise is loaded: decides increments and whether a weight is logged. */
export function loadType(ex) {
  if (ex.timed && !ex.needs.some((n) => n === 'dumbbells')) return 'bodyweight';
  if (ex.needs.includes('barbell')) return 'barbell';
  if (ex.needs.includes('dumbbells')) return 'dumbbell';
  if (ex.needs.includes('kettlebell')) return 'kettlebell';
  if (ex.needs.includes('gym')) return 'machine';
  if (ex.needs.includes('bands')) return 'band';
  return 'bodyweight';
}
export const usesWeight = (ex) => !['bodyweight', 'band'].includes(loadType(ex));

// ---------- Gear and places ----------

export function enabledPlaces(profile) {
  const eq = profile.equipment || {};
  const places = Object.keys(PLACES).filter((p) => eq[p]);
  return places.length ? places : ['bodyweight'];
}

export function gearForPlace(profile, place) {
  if (place === 'gym') return [...ALL_GEAR];
  if (place === 'homeGear') return Object.keys(GEAR_NAMES).filter((g) => profile.homeItems?.[g]);
  return [];
}

export const primaryPlace = (profile) => enabledPlaces(profile)[0];

export const hasGear = (ex, gear) => ex.needs.every((n) => gear.includes(n));

// ---------- Slot resolution ----------

const candidatesFor = (slot, gear) => EXERCISES.filter(
  (e) => e.muscle === slot.muscle && !!e.mobility === !!slot.mobility && hasGear(e, gear),
);

/** Best exercise for a movement slot with the gear at hand. */
export function resolveExercise(slot, availableGear, exState = {}, { preferred, exclude = [], avoid = [] } = {}) {
  let list = candidatesFor(slot, availableGear);
  const fresh = list.filter((e) => !exclude.includes(e.id));
  if (fresh.length) list = fresh;
  const wanted = list.find((e) => e.id === preferred);
  if (wanted) return wanted;
  const score = (e) => (e.compound === !!slot.compound ? 200 : 0)
    + (e.pattern === slot.pattern ? 100 : 0)
    + (!!e.rear === !!slot.rear ? 50 : 0)
    + (exState[e.id] ? 20 : 0)
    + (e.needs.length ? 10 : 0)
    - (avoid.includes(e.id) ? 30 : 0);
  // Array.sort is stable, so library order breaks ties.
  return list.slice().sort((a, b) => score(b) - score(a))[0] || null;
}

/** Other exercises that fill the same slot, closest matches first. */
export function alternatives(slot, gear, currentId) {
  const rank = (e) => (e.pattern === slot.pattern ? 2 : 0) + (e.compound === !!slot.compound ? 1 : 0);
  return candidatesFor(slot, gear).filter((e) => e.id !== currentId).sort((a, b) => rank(b) - rank(a));
}

// ---------- Split templates ----------

const slot = (muscle, pattern, compound = false) => ({ muscle, pattern, compound });
const S = {
  squat: slot('quads', 'squat', true), lunge: slot('quads', 'lunge', true),
  hinge: slot('hamstrings', 'hinge', true), glute: slot('glutes', 'hinge', true),
  bench: slot('chest', 'push-h', true), press: slot('shoulders', 'push-v', true),
  row: slot('back', 'pull-h', true), pulldown: slot('back', 'pull-v', true),
  fly: slot('chest', 'isolation'), lateral: slot('shoulders', 'isolation'),
  rear: { ...slot('shoulders', 'isolation'), rear: true },
  curl: slot('biceps', 'isolation'), triceps: slot('triceps', 'isolation'),
  legExt: slot('quads', 'isolation'), legCurl: slot('hamstrings', 'isolation'),
  calf: slot('calves', 'isolation'), core: slot('core', 'core'),
  mobHam: { ...slot('hamstrings', 'core'), mobility: true },
  mobBack: { ...slot('back', 'core'), mobility: true },
  mobHip: { ...slot('quads', 'core'), mobility: true },
  mobChest: { ...slot('chest', 'core'), mobility: true },
};

const T = {
  full1: ['Hele kroppen', 'Alle store muskelgrupper', 'squat bench row hinge press pulldown curl triceps calf core'],
  fullA: ['Hele kroppen A', 'Squat, pres og roning', 'squat bench row hinge lateral triceps core'],
  fullB: ['Hele kroppen B', 'Hofte, skuldre og træk', 'hinge press pulldown lunge bench curl calf'],
  fullC: ['Hele kroppen C', 'Ben, bryst og ryg', 'squat bench pulldown glute row press curl core'],
  upperA: ['Overkrop A', 'Bryst og ryg', 'bench row press pulldown fly lateral curl triceps'],
  upperB: ['Overkrop B', 'Skuldre og træk', 'press pulldown bench row fly triceps curl'],
  lowerA: ['Underkrop A', 'Squat og baglår', 'squat hinge lunge legCurl calf core'],
  lowerB: ['Underkrop B', 'Hofte og balder', 'hinge squat glute legExt calf core'],
  push: ['Push', 'Bryst, skuldre og triceps', 'bench press bench fly lateral triceps'],
  pushB: ['Push B', 'Skuldre, bryst og triceps', 'press bench bench lateral fly triceps'],
  pull: ['Pull', 'Ryg og biceps', 'pulldown row row rear curl curl'],
  pullB: ['Pull B', 'Ryg og biceps', 'row pulldown row rear curl core'],
  legs: ['Ben', 'Forlår, baglår og lægge', 'squat hinge lunge legCurl calf core'],
  legsB: ['Ben B', 'Balder og baglår', 'hinge squat glute legExt calf core'],
  easy: ['Let dag', 'Gang eller let løb, smidighed og core', 'mobHam mobHip mobBack mobChest core core'],
  run: ['Løbedag', 'Løb, smidighed og core', 'mobHam mobHip mobBack core core'],
};

function splitFor(days, running) {
  const plain = {
    1: ['full1'], 2: ['fullA', 'fullB'], 3: ['fullA', 'fullB', 'fullC'],
    4: ['upperA', 'lowerA', 'upperB', 'lowerB'],
    5: ['upperA', 'lowerA', 'push', 'pull', 'legsB'],
    6: ['push', 'pull', 'legs', 'pushB', 'pullB', 'legsB'],
    7: ['push', 'pull', 'legs', 'pushB', 'pullB', 'legsB', 'easy'],
  };
  const withRun = {
    5: ['upperA', 'lowerA', 'upperB', 'lowerB', 'run'],
    6: ['push', 'pull', 'legs', 'upperA', 'lowerB', 'run'],
    7: ['push', 'pull', 'legs', 'pushB', 'pullB', 'legsB', 'run'],
  };
  return (running && withRun[days]) || plain[days];
}

// ---------- Volume and time ----------

const WEEKLY_BASE = { new: 8, some: 12, trained: 16 };
const MUSCLE_FACTOR = { chest: 1, back: 1.1, quads: 1, shoulders: 0.8, hamstrings: 0.8, biceps: 0.6, triceps: 0.6, glutes: 0.6, calves: 0.5, core: 0.6 };
const WARMUP_MIN = 5;
export const MAX_PRIORITY_SETS = 4;

const setMinutes = (item) => (item.slot.mobility ? 1.5 : item.slot.compound ? 2.5 : 2);

/** Estimated session length, including warm-up and any required run. */
export function estimateMinutes(day) {
  const work = day.items.reduce((sum, it) => sum + it.sets * setMinutes(it), 0);
  const run = day.run && !day.run.optional ? day.run.minutes : 0;
  return Math.round(WARMUP_MIN + work + run);
}

function repScheme(goal, compound) {
  if (goal === 'health') return compound ? { repMin: 8, repMax: 12, restSec: 90 } : { repMin: 12, repMax: 15, restSec: 60 };
  const short = goal === 'fatloss';
  return compound ? { repMin: 6, repMax: 10, restSec: short ? 90 : 150 } : { repMin: 10, repMax: 15, restSec: short ? 45 : 75 };
}

/** Rep range for the exercise actually performed (bodyweight and timed differ). */
export function repRange(item, ex) {
  if (ex.timed) return { repMin: 30, repMax: 60 };
  if (['bodyweight', 'band'].includes(loadType(ex))) return { repMin: item.repMin, repMax: item.repMax + 5 };
  return { repMin: item.repMin, repMax: item.repMax };
}

/** Removes volume until the day fits. Priority muscles are trimmed last. */
function fitDay(day, minutes) {
  const over = () => estimateMinutes(day) > minutes;
  const free = (it) => !it.prio;
  const lower = (pred) => {
    // Take from the item with most sets; on ties from the muscle with most work that day.
    const load = (m) => day.items.reduce((n, x) => n + (x.slot.muscle === m ? x.sets : 0), 0);
    const rank = (it) => it.sets * 100 + load(it.slot.muscle);
    let best = null;
    for (const it of day.items) if (pred(it) && (!best || rank(it) >= rank(best))) best = it;
    if (best) best.sets -= 1;
    return !!best;
  };
  const drop = (pred, keep = 2) => {
    if (day.items.length <= keep) return false;
    for (let i = day.items.length - 1; i >= 0; i--) {
      if (pred(day.items[i])) { day.items.splice(i, 1); return true; }
    }
    return false;
  };
  const steps = [
    () => lower((it) => free(it) && !it.slot.compound && it.sets > 2),
    () => lower((it) => free(it) && it.slot.compound && it.sets > 3),
    () => drop((it) => free(it) && !it.slot.compound, 4),
    () => lower((it) => free(it) && it.slot.compound && it.sets > 2),
    () => drop((it) => free(it) && !it.slot.compound),
    () => drop((it) => free(it)),
    () => lower((it) => it.sets > 2),
    () => lower((it) => it.sets > 1),
    () => drop((it) => !it.slot.compound, 1),
    () => drop(() => true, 1),
  ];
  while (over()) {
    if (!steps.some((step) => step())) break;
  }
  // A run that does not fit is shortened.
  if (over() && day.run && !day.run.optional) {
    day.run.minutes = Math.max(10, day.run.minutes - (estimateMinutes(day) - minutes));
  }
}

const PRIORITY_SLOT = {
  chest: S.fly, back: S.row, shoulders: S.lateral, biceps: S.curl, triceps: S.triceps,
  quads: S.legExt, hamstrings: S.legCurl, glutes: S.glute, calves: S.calf, core: S.core,
};

export function cleanPriority(priority = {}) {
  const out = {};
  for (const m of MUSCLES) {
    const n = Math.min(MAX_PRIORITY_SETS, Math.round(Number(priority[m]) || 0));
    if (n > 0) out[m] = n;
  }
  return out;
}

export function buildProgram(profile, priority = {}, builtAt = new Date().toISOString()) {
  const days = Math.min(7, Math.max(1, Math.round(profile.daysPerWeek) || 3));
  const minutes = profile.minutes || 60;
  const running = !!profile.equipment?.running;
  const gear = gearForPlace(profile, primaryPlace(profile));
  const prio = cleanPriority(priority);
  const keys = splitFor(days, running);

  const templates = keys.map((key) => T[key][2].split(' ').map((s) => S[s]));
  const slotCount = {};
  for (const s of templates.flat()) if (!s.mobility) slotCount[s.muscle] = (slotCount[s.muscle] || 0) + 1;

  const makeItem = (s, sets) => ({ slot: { ...s }, exId: null, sets, ...repScheme(profile.goal, s.compound) });
  const base = WEEKLY_BASE[profile.experience] || WEEKLY_BASE.some;

  const program = {
    builtAt,
    priority: prio,
    nextIndex: 0,
    days: keys.map((key, i) => {
      const day = {
        id: `d${i + 1}-${key}`,
        name: T[key][0],
        focus: T[key][1],
        items: templates[i].map((s) => {
          if (s.mobility) return makeItem(s, 2);
          const share = Math.round((base * MUSCLE_FACTOR[s.muscle]) / slotCount[s.muscle]);
          return makeItem(s, Math.min(s.muscle === 'core' ? 3 : 4, Math.max(2, share)));
        }),
      };
      if (key === 'run') day.run = { minutes: Math.max(15, Math.min(40, minutes - 25)), optional: false };
      if (key === 'easy') day.run = { minutes: Math.max(10, Math.min(30, minutes - 25)), optional: false, walk: true };
      return day;
    }),
  };

  if (running && days >= 3 && !keys.includes('run')) {
    // Optional short finisher on two of the days.
    const preferred = program.days.filter((d) => /lower|legs|full/i.test(d.id));
    const picks = (preferred.length >= 2 ? preferred : program.days).slice(0, 2);
    for (const d of picks) d.run = { minutes: 10, optional: true };
  }

  for (const day of program.days) fitDay(day, minutes);

  // Priority sets are added on top of the fitted plan; other work makes room.
  const touched = new Set();
  for (const [muscle, extra] of Object.entries(prio)) {
    for (let n = 0; n < extra; n++) {
      let pick = null;
      for (const day of program.days) {
        for (const item of day.items) {
          if (item.slot.muscle !== muscle || item.slot.mobility || item.sets >= 6) continue;
          const score = item.sets * 10 + estimateMinutes(day) / 100;
          if (!pick || score < pick.score) pick = { item, day, score };
        }
      }
      if (pick) {
        pick.item.sets += 1;
        pick.item.prio = true;
        touched.add(pick.day);
        continue;
      }
      const day = program.days.slice().sort((a, b) => estimateMinutes(a) - estimateMinutes(b))[0];
      day.items.push({ ...makeItem(PRIORITY_SLOT[muscle], 1), prio: true });
      touched.add(day);
    }
    // Protect every slot for this muscle from trimming.
    for (const day of program.days) {
      for (const item of day.items) if (item.slot.muscle === muscle && !item.slot.mobility) item.prio = true;
    }
  }
  for (const day of touched) fitDay(day, minutes);

  const usedByDay = [];
  for (const day of program.days) {
    const inDay = [];
    for (const item of day.items) {
      item.exId = resolveExercise(item.slot, gear, {}, { exclude: inDay, avoid: usedByDay }).id;
      inDay.push(item.exId);
    }
    usedByDay.push(...inDay);
  }
  return program;
}

export function weeklySetsPerMuscle(program) {
  const totals = Object.fromEntries(MUSCLES.map((m) => [m, 0]));
  for (const day of program.days) {
    for (const item of day.items) if (!item.slot.mobility) totals[item.slot.muscle] += item.sets;
  }
  return totals;
}

// ---------- Progression (double progression) ----------

const LOWER = new Set(['quads', 'hamstrings', 'glutes', 'calves']);
const roundTo = (value, step) => Math.round(value / step) * step;

export function increment(ex, kg) {
  const lower = LOWER.has(ex.muscle);
  switch (loadType(ex)) {
    case 'barbell':
    case 'machine': return lower ? 5 : 2.5;
    case 'dumbbell': return lower || kg >= 10 ? 2 : 1;
    case 'kettlebell': return 4;
    default: return 0;
  }
}

const gridFor = (ex) => ({ barbell: 2.5, machine: 2.5, dumbbell: 1, kettlebell: 4 }[loadType(ex)] || 1);

/**
 * Returns a new exState with the result of one exercise applied.
 * `sets` are the logged sets for this exercise, `item` the program item.
 */
export function applyResult(exState, exId, sets, item) {
  const ex = exerciseById(exId);
  const done = (sets || []).filter((s) => s.done && s.reps > 0);
  if (!ex || !done.length) return exState;
  const prev = exState[exId] || { kg: 0, failStreak: 0, lastTopHit: false };
  const { repMin, repMax } = repRange(item, ex);
  const weighted = usesWeight(ex);
  const kg = weighted ? Math.max(...done.map((s) => s.kg || 0)) : 0;
  const complete = done.length >= item.sets;
  const top = complete && done.every((s) => s.reps >= repMax);
  const below = done.some((s) => s.reps < repMin);
  const worst = Math.min(...done.map((s) => s.reps));

  const next = { kg, failStreak: below ? prev.failStreak + 1 : 0, lastTopHit: top, deloaded: false, reps: null };
  if (weighted) {
    if (top && kg > 0) next.kg = kg + increment(ex, kg);
    else if (next.failStreak >= 2 && kg > 0) {
      const grid = gridFor(ex);
      let lowered = roundTo(kg * 0.9, grid);
      if (lowered >= kg) lowered = kg - grid;
      next.kg = Math.max(0, lowered);
      next.failStreak = 0;
      next.deloaded = true;
    }
  } else {
    const step = ex.timed ? 5 : 1;
    next.reps = Math.min(repMax, Math.max(repMin, worst + step));
    if (next.failStreak >= 2) {
      next.reps = repMin;
      next.failStreak = 0;
      next.deloaded = true;
    }
  }
  return { ...exState, [exId]: next };
}

/** What to aim for next time. `history` is the exState map. */
export function nextTarget(exId, history, item) {
  const ex = exerciseById(exId);
  const { repMin, repMax } = repRange(item, ex);
  const unit = ex.timed ? 'sekunder' : 'gentagelser';
  const entry = history?.[exId];
  const weighted = usesWeight(ex);

  if (!entry || (weighted && !entry.kg)) {
    const aim = ex.timed ? repMin : Math.round((repMin + repMax) / 2);
    const text = weighted
      ? ex.timed ? `Vælg en vægt du kan holde i ${aim} sekunder med lidt i reserve` : `Vælg en vægt du kan tage ${aim} gange med 2 i reserve`
      : ex.timed ? `Hold ${aim} sekunder med god teknik` : `Tag ${aim} gode gentagelser, og stop med 2 i reserve`;
    return { kg: null, reps: aim, kind: 'first', text };
  }
  if (weighted) {
    const kg = entry.kg;
    const nice = String(kg).replace('.', ',');
    if (entry.deloaded) return { kg, reps: repMax, kind: 'deload', text: `Let uge: ${nice} kg (10 % ned), byg op igen` };
    if (entry.lastTopHit) return { kg, reps: repMin, kind: 'up', text: `Op i vægt: ${nice} kg, mindst ${repMin} ${unit}` };
    return { kg, reps: repMax, kind: 'same', text: `${nice} kg, gå efter ${repMax} ${unit} i alle sæt` };
  }
  const harder = entry.lastTopHit && ex.harder ? exerciseById(ex.harder) : null;
  if (harder) {
    return { kg: 0, reps: repMax, kind: 'harder', harderId: harder.id, text: `Klar til en sværere variant: ${harder.name}` };
  }
  const reps = entry.reps || repMin;
  const kind = entry.deloaded ? 'deload' : entry.lastTopHit ? 'up' : 'same';
  const text = entry.lastTopHit
    ? `Du rammer toppen. Sænk tempoet og tag ${reps} ${unit}`
    : `Gå efter ${reps} ${unit} i alle sæt`;
  return { kg: 0, reps, kind, text };
}
