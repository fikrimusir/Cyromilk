/* question-bank.js : Freezing Point Depression only (lecture slides 32, 38-40).
   Format: { q, options:[4], answer:index, explain, ref }. Q() lists the correct option FIRST; the quiz shuffles them. */
(function () {
  const KF = 1.853;
  const Q = (q, options, explain, ref) => ({ q, options, answer: 0, explain, ref });
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const fm = n => (n < 0 ? '−' : n > 0 ? '+' : '') + Math.abs(n).toFixed(3) + ' °C';
  const t3 = n => n.toFixed(3);

  const SET1 = [
        {
          q: "According to the lecture, what is the average freezing point of milk?",
          options: ["0.000 °C", "−0.522 °C", "−1.853 °C", "−4.000 °C"],
          answer: 1,
          explain: "The normal range is −0.512 to −0.550 °C, with an average of about −0.522 °C."
        },
        {
          q: "When water is added to raw milk, what happens to its freezing point?",
          options: ["It rises closer to 0 °C", "It drops lower (more negative)", "It stays completely unchanged", "It drops to −1.853 °C"],
          answer: 0,
          explain: "Adding water dilutes the dissolved solutes, reducing freezing point depression and pushing Tf closer to 0 °C."
        },
        {
          q: "A milk sample freezes at −0.495 °C (pure milk = −0.550 °C). What is the % added water?",
          options: ["5.0%", "8.0%", "10.0%", "15.0%"],
          answer: 2,
          explain: "((−0.550 − (−0.495)) / −0.550) × 100 = (−0.055 / −0.550) × 100 = 10.0% added water."
        },
        {
          q: "Which small dissolved solute makes up about 52% of milk's solids-not-fat?",
          options: ["Milk fat globules", "Casein micelles", "Lactose", "Triglycerides"],
          answer: 2,
          explain: "Lactose (4.6% of milk, ~52% of SNF) is dissolved, and low-molecular-weight dissolved molecules depress the freezing point most. Fat globules and casein micelles are emulsified/colloidal."
        },
        {
          q: "Why does skimming fat from milk have virtually NO effect on its freezing point?",
          options: ["Fat has a freezing point of 0 °C", "Fat globules are suspended, not dissolved solutes", "Fat reacts with lactose to balance molality", "Fat increases the Kf constant"],
          answer: 1,
          explain: "Freezing point depression is a colligative property that depends on the number of dissolved particles; fat globules are dispersed in an emulsion, not dissolved."
        },
        {
          q: "If milk has a total solute molality of 0.25 mol/kg (i = 1, Kf = 1.853 °C·kg/mol), what is its freezing point?",
          options: ["−0.463 °C", "+0.463 °C", "−0.550 °C", "−0.371 °C"],
          answer: 0,
          explain: "ΔTf = i × Kf × m = 1 × 1.853 × 0.25 = 0.463 °C, so Tf = 0 − 0.463 = −0.463 °C."
        },
        {
          q: "A milk sample freezes at −0.45 °C and pure milk freezes at −0.55 °C. What % water may have been added?",
          options: ["10.0%", "15.0%", "18.2%", "20.0%"],
          answer: 2,
          explain: "((−0.55 − (−0.45)) / −0.55) × 100 = (−0.10 / −0.55) × 100 ≈ 18.2% added water."
        },
        {
          q: "What is a primary source of unintentional added water in milk?",
          options: ["Residual rinse water and condensation in the milking system", "Hydration of casein micelles", "Hydrolysis of lactose", "Coalescence of fat globules"],
          answer: 0,
          explain: "The lecture names residual rinse water and condensation in the milking system as the main unintentional sources of added water."
        }
      ];

  const CONCEPTS = [
    Q('Freezing point depression is a colligative property. What does it depend on?',
      ['The number of dissolved particles', 'The colour of the solution', 'The size of the container', 'The density of the solution'],
      'FPD is associated with the number of dissolved molecules (slide 39).', 'Slide 39'),
    Q('At the same concentration, which sugar depresses the freezing point more?',
      ['Glucose (monosaccharide)', 'Sucrose (disaccharide)', 'They depress it equally', 'Neither; sugars raise the freezing point'],
      'The lower the molecular weight, the greater the depression. This is why glucose or fructose gives a softer ice cream than sucrose (slide 39).', 'Slide 39'),
    Q('What are the Van\'t Hoff factors (i) for sucrose and NaCl?',
      ['Sucrose i = 1, NaCl i = 2', 'Sucrose i = 2, NaCl i = 1', 'Both i = 2', 'Both i = 1'],
      'Sucrose does not dissociate (i = 1); NaCl dissociates into two ions (i = 2).', 'Slides 39–40'),
    Q('In ΔTf = i · Kf · m, what does m represent?',
      ['Molality: moles of solute per kg of solvent', 'The mass of the sample in grams', 'Molarity: moles per litre of solution', 'The melting point of the solvent'],
      'm is the molality of the solute: moles of solute per kilogram of solvent.', 'Slide 39'),
    Q('Which milk components are dissolved and therefore lower its freezing point?',
      ['Lactose, soluble proteins and minerals', 'Fat globules', 'Casein micelles', 'Fat globules and casein micelles'],
      'Milk is a solution of lactose, soluble proteins and minerals, a colloid of casein micelles and an oil-in-water emulsion of fat globules.', 'Slides 32, 39')
  ];

  const NORMAL = [
    Q('What is the normal freezing point range of milk?',
      ['−0.512 to −0.550 °C', '0 to −0.100 °C', '−1.000 to −2.000 °C', '−0.300 to −0.400 °C'],
      'Milk usually freezes between −0.512 and −0.550 °C, averaging about −0.522 °C.', 'Slide 38'),
    Q('What does under-feeding do to the freezing point of milk?',
      ['It increases it (less negative)', 'It decreases it (more negative)', 'It has no effect', 'It stops the milk from freezing'],
      'Under-feeding causes increased freezing points.', 'Slide 38'),
    Q('Why does a cow drinking a large amount of water temporarily raise milk\'s freezing point?',
      ['Milk is iso-osmotic with blood', 'Water dissolves the fat globules', 'Water lowers the lactose molar mass', 'Water raises the Kf constant'],
      'Large temporary increases occur after consuming large amounts of water because milk is iso-osmotic with blood.', 'Slide 38'),
    Q('Which variables are the most significant when interpreting added water?',
      ['Nutritional status of the herd and access to water', 'Colour of the milk and the packaging', 'Name of the breed and farm size', 'Fat percentage only'],
      'The most significant variables are the nutritional status of the herd and the access to water.', 'Slide 38'),
    Q('A pure milk sample freezes at −0.540 °C. Is that normal?',
      ['Yes, it is within −0.512 to −0.550 °C', 'No, it must be exactly −0.522 °C', 'No, it proves added water', 'It cannot be judged without the fat content'],
      '−0.540 °C lies inside the normal range of −0.512 to −0.550 °C.', 'Slide 38')
  ];

  const USES = [
    Q('What is the main use of freezing point in the dairy industry?',
      ['Determining added water (adulteration)', 'Measuring vitamin content', 'Counting bacteria', 'Measuring fat percentage'],
      'Freezing point is used to determine added water (mainly).', 'Slide 38'),
    Q('Which of these is also a use of freezing point listed in the lecture?',
      ['Estimating whey powder content in skim milk powder', 'Measuring casein micelle size', 'Detecting mycotoxins', 'Counting somatic cells'],
      'The lecture lists estimating whey powder contents in skim milk powder.', 'Slide 38'),
    Q('Freezing point can be used to determine which property of cheese?',
      ['Water activity', 'Fat globule size', 'Starter culture type', 'Lactose intolerance risk'],
      'The lecture lists determining the water activity of cheese.', 'Slide 38'),
    Q('Variations in freezing point can reveal differences in which of the animal\'s conditions?',
      ['Feed, health or hydration level', 'Only its breed name', 'Only its age in years', 'None of these'],
      'Freezing point is used to detect variations in feed, health or hydration level of the milking animal.', 'Slide 38'),
    Q('Freezing point testing helps to ensure which of the following?',
      ['Authenticity of the milk source', 'That the milk is sterile', 'That the milk is homogenised', 'That the milk is acidic'],
      'The lecture lists ensuring authenticity of the milk source.', 'Slide 38')
  ];

  function waterSet() {
    const out = [Q('A milk sample freezes at −0.45 °C. Pure milk freezes at −0.55 °C. What % of water may have been added?',
      ['18.2%', '81.8%', '22.2%', '10.0%'],
      '((−0.55 − (−0.45)) / −0.55) × 100 = (−0.10 / −0.55) × 100 ≈ 18.2% (slide 40, example 2).', 'Slide 40')];
    for (let k = 0; k < 7; k++) {
      const base = pick([-0.550, -0.522, -0.512]), pct = pick([3, 5, 8, 10, 12, 15, 20, 25]);
      const s = Math.round(base * (1 - pct / 100) * 1000) / 1000;
      if (k < 4) {
        const p = (base - s) / base * 100;
        out.push(Q(`Pure milk freezes at ${fm(base)}. A sample freezes at ${fm(s)}. What % of water has been added?`,
          [p.toFixed(1) + '%', (100 - p).toFixed(1) + '%', ((base - s) / s * 100).toFixed(1) + '%', (p / 2).toFixed(1) + '%'],
          `% water = ((${fm(base)} − (${fm(s)})) / ${fm(base)}) × 100 ≈ ${p.toFixed(1)}%.`, 'Slide 40'));
      } else {
        out.push(Q(`Pure milk freezes at ${fm(base)}. If ${pct}% water is added, what is the new freezing point?`,
          [fm(s), fm(base * (1 + pct / 100)), fm(base * pct / 100), fm(-s)],
          `Tsample = Tbase × (1 − ${pct}/100) = ${fm(base)} × ${(1 - pct / 100).toFixed(2)} ≈ ${fm(s)}.`, 'Slide 40'));
      }
    }
    return out;
  }

  function calcSet() {
    const out = [
      Q('Milk needs an FPD of 0.55 °C to be considered pure. What total solute molality is required (i = 1, Kf = 1.853)?',
        ['0.297 mol/kg', '0.550 mol/kg', '1.019 mol/kg', '0.148 mol/kg'], 'm = ΔTf / (i × Kf) = 0.55 / 1.853 ≈ 0.297 mol/kg (slide 40, example 5).', 'Slide 40'),
      Q('10 g of sucrose (342 g/mol) is added to 1 kg of milk that freezes at −0.55 °C. What is the new freezing point?',
        ['−0.604 °C', '−0.496 °C', '−0.054 °C', '−0.550 °C'], 'm = 10/342/1 = 0.0292 mol/kg; ΔTf = 1.853 × 0.0292 ≈ 0.054 °C; Tf = −0.55 − 0.054 = −0.604 °C. The slide treats the 1 kg of milk as the solvent mass (example 1).', 'Slide 40'),
      Q('200 g of lactose (342 g/mol) is dissolved in 5 kg of water. What is the FPD of the ice cream mix?',
        ['0.217 °C', '1.084 °C', '0.043 °C', '0.434 °C'], 'm = 200/342/5 = 0.117 mol/kg; ΔTf = 1 × 1.853 × 0.117 ≈ 0.217 °C (example 3).', 'Slide 40'),
      Q('A mix has 10 g NaCl (58.5 g/mol, i = 2) and 50 g sucrose (342 g/mol, i = 1) in 2 kg of water. What is the FPD?',
        ['0.452 °C', '0.294 °C', '0.317 °C', '0.135 °C'], 'm = (2 × 10/58.5 + 50/342) / 2 = 0.244 mol/kg; ΔTf = 1.853 × 0.244 ≈ 0.452 °C (example 4).', 'Slide 40')
    ];
    for (let k = 0; k < 2; k++) {
      const g = pick([5, 10, 20, 30]), kg = pick([2, 4, 5]), c = KF * (g / 342) / kg;
      out.push(Q(`${g} g of sucrose (342 g/mol, i = 1) is dissolved in ${kg} kg of water. What is the FPD (Kf = 1.853)?`,
        [t3(c) + ' °C', t3(KF * (g / 342) * kg) + ' °C', t3(2 * c) + ' °C', t3(c / 2) + ' °C'],
        `m = ${g}/342/${kg} = ${(g / 342 / kg).toFixed(4)} mol/kg; ΔTf = 1 × 1.853 × m ≈ ${t3(c)} °C.`, 'Slides 39–40'));
    }
    const gs = pick([5, 10, 15]), gu = pick([20, 50, 100]), kg = pick([1, 2, 4]);
    const a = gs / 58.5, b = gu / 342, f = x => t3(KF * x / kg) + ' °C';
    out.push(Q(`A mix has ${gs} g NaCl (58.5 g/mol, i = 2) and ${gu} g sucrose (342 g/mol, i = 1) in ${kg} kg of water. What is the FPD?`,
      [f(2 * a + b), f(a + b), f(2 * a), f(b)],
      `m = (2 × ${gs}/58.5 + ${gu}/342) / ${kg}; ΔTf = 1.853 × m ≈ ${f(2 * a + b)}.`, 'Slides 39–40'));
    const d = pick([0.45, 0.50, 0.52, 0.55]);
    out.push(Q(`A milk sample has an FPD of ${d.toFixed(2)} °C. What is its total solute molality (i = 1, Kf = 1.853)?`,
      [(d / KF).toFixed(3) + ' mol/kg', (d * KF).toFixed(3) + ' mol/kg', (KF / d).toFixed(3) + ' mol/kg', (d / (2 * KF)).toFixed(3) + ' mol/kg'],
      `m = ΔTf / (i × Kf) = ${d.toFixed(2)} / 1.853 ≈ ${(d / KF).toFixed(3)} mol/kg.`, 'Slide 39'));
    return out;
  }

  window.QUIZ_SETS = [
    { id: 'mix', emoji: '🧊', title: 'Freezing Point Mix', desc: 'The original 8 questions: basics, added water and Kf.', ref: 'Slides 38–40', questions: SET1 },
    { id: 'concepts', emoji: '🧪', title: 'Concepts & Colligative Properties', desc: 'Dissolved particles, i, Kf and molality.', ref: 'Slides 32, 39', questions: CONCEPTS },
    { id: 'normal', emoji: '🐄', title: 'Normal Milk & Natural Variation', desc: 'Normal range, feeding and water intake.', ref: 'Slide 38', questions: NORMAL },
    { id: 'uses', emoji: '🏭', title: 'Uses of Freezing Point', desc: 'What the dairy industry uses it for.', ref: 'Slide 38', questions: USES },
    { id: 'water', emoji: '💧', title: 'Added-Water Calculations', desc: 'New numbers every time, plus slide 40 example 2.', ref: 'Slide 40', count: 8, build: waterSet },
    { id: 'calc', emoji: '🧮', title: 'ΔTf = i·Kf·m Calculations', desc: 'New numbers every time, plus slide 40 examples 1, 3, 4, 5.', ref: 'Slides 39–40', count: 8, build: calcSet }
  ];
  window.QUIZ_SETS.push({ id: 'mixed', emoji: '🎲', title: 'Mixed Challenge', desc: '10 random questions from every set.', ref: 'Slides 32, 38–40', count: 10,
    build: function () {
      var all = [];
      window.QUIZ_SETS.forEach(function (st) { if (st.id !== 'mixed') all = all.concat(st.build ? st.build() : st.questions); });
      for (var i = all.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = all[i]; all[i] = all[j]; all[j] = t; }
      return all.slice(0, 10);
    } });
  window.getSetQuestions = st => (st.build ? st.build() : st.questions).map(x => ({ ...x }));
  window.QUIZ_SETS.forEach(st => window.getSetQuestions(st).forEach((x, i) => {
    if (x.options.length !== 4 || x.answer < 0 || x.answer > 3 || new Set(x.options).size !== 4)
      console.warn('Question bank:', st.id, 'question', i + 1, 'needs 4 unique options and a valid answer');
  }));
    function buildFinalAssessment() {
    var shuffleArr = function (arr) {
      var a = arr.slice();
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    };
    var concepts = shuffleArr(CONCEPTS.concat(NORMAL)).slice(0, 10);
    var qcPool = USES.concat([SET1[0], SET1[1], SET1[3], SET1[4], SET1[7]]);
    var qc = shuffleArr(qcPool).slice(0, 5);
    var calcs = shuffleArr(waterSet().slice(0, 5).concat(calcSet().slice(0, 5)));
    return shuffleArr(concepts.concat(qc).concat(calcs)).slice(0, 25).map(function (x) {
      return { q: x.q, options: x.options.slice(), answer: x.answer, explain: x.explain, ref: x.ref || 'FSD46803' };
    });
  }
  window.getFinalAssessmentQuestions = buildFinalAssessment;
})();
