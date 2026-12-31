// The exercise library. Pure: no DOM, no storage.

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
  ['incline-push-up', 'Armbøjninger med hænderne hævet', 'chest', 'triceps core', 'push-h', [], 'c', 'Hænderne på et solidt bord eller en bænk. Kroppen lige, brystet helt ned til kanten.', { harder: 'push-up' }],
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
  ['bench-dip', 'Dips på stol', 'triceps', 'chest shoulders', 'isolation', [], 'i', 'Brug en stabil stol, sænk til ca. 90 grader i albuen.', { harder: 'diamond-push-up' }],
  // Quads
  ['back-squat', 'Squat med vægtstang', 'quads', 'glutes core', 'squat', [B], 'c', 'Spænd i maven, knæene følger tæerne, og gå så dybt du kan med flad ryg.'],
  ['leg-press', 'Benpres', 'quads', 'glutes', 'squat', [G], 'c', 'Lænden bliver mod ryglænet. Lås ikke knæene hårdt.'],
  ['hack-squat', 'Hack squat i maskine', 'quads', 'glutes', 'squat', [G], 'c', 'Fødderne lidt fremme på pladen og rolig sænkning.'],
  ['goblet-squat', 'Goblet squat', 'quads', 'glutes core', 'squat', [D], 'c', 'Hold vægten tæt mod brystet og sæt dig ned mellem hælene.'],
  ['kb-goblet-squat', 'Goblet squat med kettlebell', 'quads', 'glutes core', 'squat', [K], 'c', 'Hold kuglen ved brystet, albuerne inden for knæene.'],
  ['band-squat', 'Squat med elastik', 'quads', 'glutes', 'squat', [E], 'c', 'Stå på elastikken og hold den ved skuldrene.'],
  ['air-squat', 'Squat med kropsvægt', 'quads', 'glutes', 'squat', [], 'c', 'Sænk på 3 sekunder, hold 1 sekund i bunden.', { harder: 'split-squat' }],
  ['split-squat', 'Split squat', 'quads', 'glutes', 'squat', [], 'c', 'Lang stående stilling, sænk bageste knæ næsten til gulvet. Tæl pr. ben.', { harder: 'bulgarian-squat' }],
  ['bulgarian-squat', 'Bulgarsk split squat', 'quads', 'glutes', 'squat', [], 'c', 'Bageste fod på en stol eller sofa. Tæl pr. ben.', { harder: 'pistol-squat' }],
  ['pistol-squat', 'Etbens squat (pistol)', 'quads', 'glutes core', 'squat', [], 'c', 'Det frie ben strakt frem. Sænk kontrolleret, og hold i en dørkarm, hvis du skal. Tæl pr. ben.'],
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
  ['plank', 'Planke', 'core', 'shoulders', 'core', [], 'i', 'Albuerne under skuldrene, spænd mave og balder.', { timed: true, harder: 'hollow-hold' }],
  ['dead-bug', 'Dead bug', 'core', '', 'core', [], 'i', 'Lænden mod gulvet, mens du strækker modsat arm og ben.'],
  ['side-plank', 'Sideplanke', 'core', '', 'core', [], 'i', 'Lige linje fra skulder til ankel. Tiden gælder hver side.', { timed: true }],
  ['hollow-hold', 'Hollow hold', 'core', '', 'core', [], 'i', 'Lænden presset ned, arme og ben lige over gulvet.', { timed: true }],
  ['cable-pallof-press', 'Pallof press i kabel', 'core', '', 'core', [G], 'i', 'Stå med siden til, pres hænderne frem og modstå vridningen. Tæl pr. side.'],
  ['pallof-press', 'Pallof press med elastik', 'core', '', 'core', [E], 'i', 'Pres hænderne frem og modstå vridningen. Tæl pr. side.'],
  ['farmer-walk', 'Farmer’s walk', 'core', 'back', 'carry', [D], 'c', 'Tunge vægte, rank ryg og korte skridt. Gå i den angivne tid.', { timed: true }],
  // Mobility (easy days)
  ['worlds-greatest', 'Dyb lunge med rotation', 'hamstrings', 'glutes', 'core', [], 'i', 'Lang lunge, hånden i gulvet, og drej brystet op mod loftet. Skift side.', { mobility: true, timed: true }],
  ['cat-cow', 'Kat og ko', 'back', 'core', 'core', [], 'i', 'Rund og svaj ryggen roligt i takt med vejrtrækningen.', { mobility: true, timed: true }],
  ['hip-flexor-stretch', 'Hoftebøjerstræk', 'quads', 'glutes', 'core', [], 'i', 'Knælende, tip bækkenet frem og hold. Skift side.', { mobility: true, timed: true }],
  ['chest-opener', 'Brystkasseåbner på gulvet', 'chest', 'shoulders', 'core', [], 'i', 'Lig på siden og før den øverste arm i en stor bue bagud.', { mobility: true, timed: true }],
];

// Difficulty: 1 = anyone, 2 = some training, 3 = advanced. Everything not listed is 1.
const LEVEL2 = ['decline-push-up', 'pull-up', 'chin-up', 'feet-inverted-row', 'barbell-row', 'overhead-press', 'back-squat',
  'hack-squat', 'bulgarian-squat', 'deadlift', 'slider-curl', 'skull-crusher', 'diamond-push-up', 'hanging-knee-raise', 'hollow-hold'];
const LEVEL3 = ['archer-push-up', 'elevated-pike-push-up', 'pistol-squat', 'nordic-curl'];

export const EXERCISES = ROWS.map(([id, name, muscle, secondary, pattern, needs, type, cue, flags]) => ({
  id, name, muscle, secondary: secondary ? secondary.split(' ') : [], pattern, needs,
  compound: type === 'c', cue, level: LEVEL3.includes(id) ? 3 : LEVEL2.includes(id) ? 2 : 1, ...(flags || {}),
}));

const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
export const exerciseById = (id) => BY_ID.get(id);
// The ladder works both ways: the easier variant is whatever names this one as harder.
for (const e of EXERCISES) if (e.harder) BY_ID.get(e.harder).easier ??= e.id;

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

/** The hardest ladder level offered at each experience level. */
export const MAX_LEVEL = { new: 1, some: 2, trained: 3 };
