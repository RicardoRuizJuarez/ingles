(function () {
  "use strict";

  var ROUND_SIZE = 10;

  // ---------- Utils ----------
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function load(key, def) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v === null ? def : v; } catch (e) { return def; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* no storage */ }
  }
  function $(id) { return document.getElementById(id); }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function slashes(ipa) { return ipa ? "/" + ipa + "/" : ""; }

  // ---------- Sound (Web Speech API, built into the browser) ----------
  var SOUND_KEY = "sound_on";
  var synth = window.speechSynthesis;
  var soundOn = load(SOUND_KEY, true) !== false;
  var voice = null;

  // Prefer a natural US English voice if the system has one
  function pickVoice() {
    if (!synth) return;
    var voices = synth.getVoices().filter(function (v) { return /^en[-_]/i.test(v.lang); });
    var rank = function (v) {
      var s = 0;
      if (/en[-_]US/i.test(v.lang)) s += 3;
      else if (/en[-_]GB/i.test(v.lang)) s += 2;
      if (/google|natural|neural|samantha|daniel|aria|jenny/i.test(v.name)) s += 4;
      if (v.localService) s += 1;
      return s;
    };
    voices.sort(function (a, b) { return rank(b) - rank(a); });
    voice = voices[0] || null;
  }
  if (synth) {
    pickVoice();
    if ("onvoiceschanged" in synth) synth.onvoiceschanged = pickVoice;
  }

  // force = true: speak even if auto sound is off (user pressed a 🔊 button)
  function speak(text, force, rate) {
    if (!synth || !text || (!soundOn && !force)) return;
    synth.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.lang = voice ? voice.lang : "en-US";
    if (voice) u.voice = voice;
    u.rate = rate || 0.9;
    synth.speak(u);
  }

  function speakButton(text, rate) {
    var b = el("button", "speak", "🔊");
    b.title = "Listen";
    if (!synth) b.classList.add("hidden");
    b.addEventListener("click", function (ev) { ev.stopPropagation(); speak(text, true, rate); });
    return b;
  }

  function renderSoundToggle() {
    var b = $("btn-sound");
    if (!synth) { b.classList.add("hidden"); return; }
    b.textContent = soundOn ? "🔊" : "🔇";
    b.title = soundOn ? "Sound on (click to mute)" : "Sound off (click to unmute)";
  }

  // ---------- IPA ----------
  var IPA = window.IPA || {};
  // "run into" -> "rʌn ˈɪntuː"
  function ipaOf(term) {
    var parts = term.toLowerCase().split(" ").map(function (w) { return IPA[w]; });
    return parts.every(Boolean) ? parts.join(" ") : "";
  }

  // ---------- Data: vocabulary decks ----------
  // Every item: { id, term, ipa, es, en, ok, bad[3], confusers: [similar terms] }

  // Phrasal verbs: similar ones share the base verb (look after / look for)
  // or the particle (burn down / break down). Same base verb weighs more.
  function similarity(a, b) {
    var pa = a.split(" "), pb = b.split(" "), score = 0;
    if (pa[0] === pb[0]) score += 2;
    pa.slice(1).forEach(function (p) { if (pb.indexOf(p, 1) > 0) score += 1; });
    return score;
  }

  var PV_EN = window.PHRASAL_VERBS_EN || {};
  var PV_ITEMS = window.PHRASAL_VERBS.map(function (e) {
    return { id: e[0], term: e[0], ipa: ipaOf(e[0]), es: e[1], en: PV_EN[e[0]] || e[1], ok: e[2], bad: e.slice(3, 6) };
  });
  PV_ITEMS.forEach(function (it) {
    var scored = shuffle(PV_ITEMS)
      .filter(function (o) { return o !== it; })
      .map(function (o) { return { o: o, s: similarity(it.term, o.term) }; })
      .filter(function (x) { return x.s > 0; });
    scored.sort(function (x, y) { return y.s - x.s; });
    it.confusers = scored.map(function (x) { return x.o.term; });
  });

  var VERB_ITEMS = (window.VERBS || []).map(function (e) {
    return { id: e[0], term: e[0], ipa: ipaOf(e[0]), es: e[1], en: e[2], ok: e[3], bad: e.slice(4, 7), confusers: e[7].split(",") };
  });

  // Verbs that have a picture (emoji)
  var PICS = window.VERB_PICTURES || {};
  VERB_ITEMS.forEach(function (it) { if (PICS[it.term]) it.pic = PICS[it.term]; });
  var PIC_ITEMS = VERB_ITEMS.filter(function (it) { return it.pic; });

  // Past simple and past participle (data/verb-forms.js)
  var FORMS = window.VERB_FORMS || {};
  VERB_ITEMS.forEach(function (it) {
    var f = FORMS[it.term];
    if (!f) return;
    var p = f.split("|");
    it.past = p[0];
    it.pp = p[1];
    it.alts = p[2] ? p[2].split(",") : [];
    it.traps = p[3] ? p[3].split(",") : [];
  });
  var FORM_ITEMS = VERB_ITEMS.filter(function (it) { return it.past; });

  // The regular form: like -> liked, study -> studied, play -> played
  function regularPast(b) {
    if (/e$/.test(b)) return b + "d";
    if (/[^aeiou]y$/.test(b)) return b.slice(0, -1) + "ied";
    return b + "ed";
  }

  // Typical spelling mistakes of a regular form: stopped -> stoped, visited -> visitted,
  // studied -> studyed, played -> plaied, liked -> likeed
  function spellingMistakes(b, correct) {
    var out = [];
    if (!/ed$/.test(correct)) return out;
    var stem = correct.slice(0, -2);
    var last = b.charAt(b.length - 1);
    if (stem.length === b.length + 1 && stem.charAt(stem.length - 1) === last) out.push(b + "ed");      // stopped -> stoped
    else if (/(^|[^aeiou])[aeiou][bdgklmnprt]$/.test(b)) out.push(b + last + "ed");                     // visited -> visitted, opened -> openned
    if (/[^aeiou]y$/.test(b)) out.push(b + "ed");                                                      // studyed
    if (/[aeiou]y$/.test(b)) out.push(b.slice(0, -1) + "ied");                                         // plaied
    return out;
  }

  // Other real forms of the verb, a classic confusion: attending, attends
  function ingForm(b, correct) {
    if (/ie$/.test(b)) return b.slice(0, -2) + "ying";                                // die -> dying
    if (/[^e]e$/.test(b)) return b.slice(0, -1) + "ing";                              // like -> liking
    if (correct === b + b.charAt(b.length - 1) + "ed") return b + b.charAt(b.length - 1) + "ing"; // stop -> stopping
    return b + "ing";
  }
  function sForm(b) {
    if (/(s|sh|ch|x|z|o)$/.test(b)) return b + "es";
    if (/[^aeiou]y$/.test(b)) return b.slice(0, -1) + "ies";
    return b + "s";
  }

  // 2 wrong options for "past" or "pp" of a verb. Never an accepted form.
  function wrongForms(it, which) {
    var correct = which === "past" ? it.past : it.pp;
    var other = which === "past" ? it.pp : it.past;
    var b = it.term;
    var bad = [correct].concat(it.alts);
    // strong distractors: the other form (went / gone), typical mistakes, regularized (goed)
    var strong = shuffle([other].concat(it.traps, [regularPast(b)]));
    // weaker ones: spelling slips, the base form and the other real forms (-ing, -s)
    var weak = shuffle(spellingMistakes(b, correct).concat([b, ingForm(b, correct), sForm(b)]));
    var fallback = [b + "ed", b + "en", b + b.charAt(b.length - 1) + "ed", correct + "ed"];
    var out = [];
    strong.concat(weak, fallback).forEach(function (w) {
      if (out.length < 2 && w && bad.indexOf(w) === -1 && out.indexOf(w) === -1) out.push(w);
    });
    return out;
  }

  // ---------- Data: pronunciation ----------
  var HARD_ITEMS = (window.HARD_WORDS || []).map(function (e) {
    return { id: e[0], term: e[0], ipa: e[1], wrongIpa: e.slice(2, 5), tip: e[5] };
  });
  var LISTEN_ITEMS = [];
  (window.MINIMAL_SETS || []).forEach(function (set, si) {
    var words = set.slice(0, 4).map(function (p) { return { term: p[0], ipa: p[1] }; });
    words.forEach(function (w) {
      LISTEN_ITEMS.push({ id: si + ":" + w.term, term: w.term, ipa: w.ipa, set: words, tip: set[4] });
    });
  });

  // ---------- Decks and modes ----------
  // kind: t2m = term -> meaning (+ sentence) | m2t = meaning -> term
  //       w2ipa = word -> IPA | listen = audio -> word
  var VOCAB_SECTIONS = function (noun) {
    var N = noun.split(" ").map(cap).join(" ");
    return [
      { title: "Unit 1 · Meanings in Spanish", cards: [
        { mode: "es-pv2m", kind: "t2m", lang: "es", title: N + " → Meaning", sub: "See the " + noun + ", choose its meaning and the correct sentence" },
        { mode: "es-m2pv", kind: "m2t", lang: "es", title: "Meaning → " + N, sub: "See the meaning, choose the right " + noun } ] },
      { title: "Unit 2 · All in English", cards: [
        { mode: "en-pv2m", kind: "t2m", lang: "en", title: N + " → Meaning", sub: "English definitions + choose the correct sentence" },
        { mode: "en-m2pv", kind: "m2t", lang: "en", title: "Meaning → " + N, sub: "Read the English definition, choose the " + noun } ] }
    ];
  };

  var DECKS = {
    pv: { name: "Phrasal Verbs", noun: "phrasal verb", items: PV_ITEMS, seenPrefix: "pv_seen_", statsKey: "pv_stats",
          sections: VOCAB_SECTIONS("phrasal verb") },
    verbs: { name: "Verbs", noun: "verb", items: VERB_ITEMS, seenPrefix: "verbs_seen_", statsKey: "verbs_stats",
             sections: VOCAB_SECTIONS("verb").concat([
               { title: "Unit 3 · Pictures", cards: [
                 { mode: "pic2v", kind: "pic2t", lang: "es", items: PIC_ITEMS, title: "Picture → Verb", sub: "Look at the picture and choose the verb" },
                 { mode: "v2pic", kind: "t2pic", lang: "es", items: PIC_ITEMS, title: "Verb → Picture", sub: "Read and listen to the verb, choose the right picture" } ] },
               { title: "Unit 4 · Past forms", cards: [
                 { mode: "v2past", kind: "form", form: "past", items: FORM_ITEMS, title: "Verb → Past simple", sub: "See the verb, choose its past simple: go → went" },
                 { mode: "v2pp", kind: "form", form: "pp", items: FORM_ITEMS, title: "Verb → Past participle", sub: "See the verb, choose its past participle: go → gone" } ] }
             ]) },
    pron: { name: "Pronunciation", noun: "word", seenPrefix: "pron_seen_", statsKey: "pron_stats",
            sections: [
              { title: "Learn", cards: [
                { screen: "sounds", title: "Sounds of English (IPA)", sub: "Every symbol with examples you can listen to and tips in Spanish" } ] },
              { title: "Practice", cards: [
                { mode: "w2ipa", kind: "w2ipa", items: HARD_ITEMS, title: "Word → IPA", sub: "Hard words like earthquake: choose the right transcription" },
                { mode: "listen", kind: "listen", items: LISTEN_ITEMS, title: "Listen → Word", sub: "Listen and choose the word: ship / sheep, walk / work…" } ] }
            ] }
  };

  function cardItems(deck, card) { return card.items || deck.items; }
  function byTermMap(items) {
    var m = {};
    items.forEach(function (it) { m[it.term] = it; });
    return m;
  }

  // Migrate progress from the first version (single mode, phrasal verbs only)
  (function migrate() {
    var old = localStorage.getItem("pv_seen");
    if (old && !localStorage.getItem("pv_seen_es-pv2m")) localStorage.setItem("pv_seen_es-pv2m", old);
    if (old) localStorage.removeItem("pv_seen");
    var stats = load("pv_stats", {});
    var first = stats[Object.keys(stats)[0]];
    if (first && typeof first.ok === "number") save("pv_stats", { "es-pv2m": stats });
  })();

  // ---------- Navigation ----------
  var SCREENS = ["screen-home", "screen-deck", "screen-sounds", "screen-game", "screen-quiz", "screen-end"];
  var current = "screen-home";
  var deck = null, card = null;

  function show(id) {
    if (typeof micStop === "function") micStop();
    current = id;
    var micBtn = $("btn-mic");
    if (micBtn) micBtn.classList.toggle("hidden", !SR || ["screen-quiz", "screen-end", "screen-game"].indexOf(id) === -1);
    SCREENS.forEach(function (s) { $(s).classList.toggle("hidden", s !== id); });
    $("btn-back").classList.toggle("hidden", id === "screen-home");
    if (id !== "screen-quiz") $("progress").textContent = "";
    if (id === "screen-home") $("title").textContent = "Learn English";
    if (id === "screen-deck") { $("title").textContent = deck.name; renderDeckMenu(); }
    window.scrollTo(0, 0);
    syncHistory();
  }

  // ---------- Android back button ----------
  // While we are not on the home screen we keep one extra entry in the browser history.
  // The phone's back button removes it (popstate) and we go back one screen instead of closing the app.
  var guarded = false, skipPop = false;
  function syncHistory() {
    if (!window.history || !history.pushState) return;
    if (current !== "screen-home" && !guarded) {
      history.pushState({ app: 1 }, "");
      guarded = true;
    } else if (current === "screen-home" && guarded) {
      guarded = false;
      skipPop = true;
      history.back();
    }
  }
  window.addEventListener("popstate", function () {
    if (skipPop) { skipPop = false; return; }
    guarded = false;
    if (current !== "screen-home") goBack();
    syncHistory(); // still inside (or the user cancelled): guard again
  });

  function renderDeckMenu() {
    var box = $("deck-units");
    box.innerHTML = "";
    deck.sections.forEach(function (sec) {
      box.appendChild(el("h2", "unit", sec.title));
      var cards = el("div", "cards");
      sec.cards.forEach(function (c) {
        var b = el("button", "card");
        b.appendChild(el("span", "card-title", c.title));
        b.appendChild(el("span", "card-sub", c.sub));
        if (c.mode) {
          var items = cardItems(deck, c);
          var seen = Math.min(load(deck.seenPrefix + c.mode, []).length, items.length);
          b.appendChild(el("span", "card-stat", "Seen " + seen + " / " + items.length));
          b.addEventListener("click", function () { startRound(c); });
        } else {
          b.addEventListener("click", function () { renderSounds(); show("screen-sounds"); $("title").textContent = c.title; });
        }
        cards.appendChild(b);
      });
      box.appendChild(cards);
    });
  }

  // ---------- Sounds of English ----------
  function renderSounds() {
    var box = $("sounds");
    box.innerHTML = "";
    var groups = {};
    var order = [];
    (window.IPA_SOUNDS || []).forEach(function (s) {
      if (!groups[s[1]]) { groups[s[1]] = []; order.push(s[1]); }
      groups[s[1]].push(s);
    });
    order.forEach(function (g) {
      box.appendChild(el("h2", "unit", g));
      var grid = el("div", "sound-grid");
      groups[g].forEach(function (s) {
        var c = el("div", "sound-card" + (s[4] ? " hard" : ""));
        var head = el("div", "sound-head");
        head.appendChild(el("span", "sound-symbol ipa", slashes(s[0])));
        if (s[4]) head.appendChild(el("span", "badge", "Hard for Spanish speakers"));
        c.appendChild(head);
        var ex = el("div", "sound-examples");
        s[2].split(",").forEach(function (w) {
          w = w.trim();
          var chip = el("button", "chip");
          chip.appendChild(el("span", null, "🔊 " + w));
          chip.addEventListener("click", function () { speak(w, true, 0.8); });
          ex.appendChild(chip);
        });
        c.appendChild(ex);
        c.appendChild(el("p", "sound-tip", s[3]));
        grid.appendChild(c);
      });
      box.appendChild(grid);
    });
  }

  // ---------- Round selection ----------
  // 10 items not seen yet in this mode. When the bank runs out it starts over.
  function pickItems(items) {
    var key = deck.seenPrefix + card.mode;
    var seen = load(key, []);
    var unseen = items.filter(function (v) { return seen.indexOf(v.id) === -1; });
    var picked = shuffle(unseen).slice(0, ROUND_SIZE);
    if (picked.length < ROUND_SIZE) {
      var chosen = picked.map(function (v) { return v.id; });
      var rest = shuffle(items.filter(function (v) { return chosen.indexOf(v.id) === -1; }));
      picked = picked.concat(rest.slice(0, ROUND_SIZE - picked.length));
      seen = [];
    }
    save(key, seen.concat(picked.map(function (v) { return v.id; })));
    return picked;
  }

  // 3 wrong items: similar ones first (they are the tricky ones), random ones to fill up.
  function distractors(it, items, map) {
    var out = [];
    var similar = (it.confusers || []).map(function (t) { return map[t]; })
      .filter(function (o) { return o && o !== it; });
    shuffle(similar.slice(0, 6)).forEach(function (o) { if (out.length < 3) out.push(o); });
    shuffle(items).forEach(function (o) {
      if (out.length < 3 && o !== it && out.indexOf(o) === -1) out.push(o);
    });
    return out;
  }

  // A question = prompt + one or more groups of 4 options (1 correct)
  function buildQuestion(it, items, map) {
    var q = { item: it, kind: card.kind };

    if (card.kind === "w2ipa") {
      q.label = "Word";
      q.prompt = it.term;
      q.promptClass = "verb";
      q.speakPrompt = true;
      q.groups = [{ key: "ipa", title: "Which transcription is correct?", correct: slashes(it.ipa), ipa: true,
        options: shuffle([it.ipa].concat(it.wrongIpa)).map(slashes) }];
      q.detail = it.tip;
      return q;
    }

    if (card.kind === "listen") {
      q.label = "Listen";
      q.prompt = "";
      q.promptClass = "listen";
      q.groups = [{ key: "word", title: "Which word did you hear?", correct: it.term, wide: true,
        options: shuffle(it.set.map(function (w) { return w.term; })) }];
      q.detail = it.tip;
      return q;
    }

    if (card.kind === "form") {
      var isPast = card.form === "past";
      var right = isPast ? it.past : it.pp;
      q.label = "Verb";
      q.prompt = it.term;
      q.promptIpa = it.ipa;
      q.promptClass = "verb";
      q.speakPrompt = true;
      q.groups = [{ key: "form", title: isPast ? "What is the past simple?" : "What is the past participle?",
        correct: right, three: true,
        options: shuffle([right].concat(wrongForms(it, card.form))) }];
      q.detail = it.term + " → " + it.past + " → " + it.pp + " (" + it.es + ")";
      return q;
    }

    if (card.kind === "pic2t" || card.kind === "t2pic") {
      // random distractors (not "similar" ones: similar verbs often share a picture, e.g. see / look)
      var others = shuffle(items.filter(function (o) { return o !== it; })).slice(0, 3);
      q.detail = it.es;
      q.example = it.ok;
      if (card.kind === "pic2t") {
        q.label = "Picture";
        q.prompt = it.pic;
        q.promptClass = "picture pic";
        q.groups = [{ key: "term", title: "Which verb is it?", correct: it.term, wide: true,
          options: shuffle([it.term].concat(others.map(function (o) { return o.term; }))) }];
      } else {
        q.label = "Verb";
        q.prompt = it.term;
        q.promptIpa = it.ipa;
        q.promptClass = "verb";
        q.speakPrompt = true;
        q.groups = [{ key: "pic", title: "Which picture is it?", correct: it.pic, wide: true, pics: true,
          options: shuffle([it.pic].concat(others.map(function (o) { return o.pic; }))) }];
      }
      return q;
    }

    var meaning = it[card.lang];
    var wrong = distractors(it, items, map);
    q.detail = meaning;
    q.example = it.ok;
    if (card.kind === "t2m") {
      q.label = cap(deck.noun);
      q.prompt = it.term;
      q.promptIpa = it.ipa;
      q.promptClass = "verb";
      q.speakPrompt = true;
      q.groups = [
        { key: "meaning", title: "What does it mean?", correct: meaning,
          options: shuffle([meaning].concat(wrong.map(function (o) { return o[card.lang]; }))) },
        { key: "sentence", title: "Which sentence is correct?", correct: it.ok,
          options: shuffle([it.ok].concat(it.bad)) }
      ];
    } else {
      q.label = "Meaning";
      q.prompt = meaning;
      q.promptClass = "meaning";
      q.groups = [
        { key: "term", title: "Which " + deck.noun + " is it?", correct: it.term, wide: true,
          options: shuffle([it.term].concat(wrong.map(function (o) { return o.term; }))) }
      ];
    }
    return q;
  }

  // ---------- Quiz ----------
  var round = [], index = 0, results = [], picks = {};
  var lastItems = []; // items of the last round, for "Repeat the same ones"

  // repeat = true: same items as the last round, in a new order with new options
  function startRound(c, repeat) {
    card = c || card;
    var items = cardItems(deck, card);
    var map = byTermMap(items);
    lastItems = repeat && lastItems.length ? shuffle(lastItems) : pickItems(items);
    round = lastItems.map(function (it) { return buildQuestion(it, items, map); });
    index = 0;
    results = [];
    $("title").textContent = deck.name + " · " + card.title;
    show("screen-quiz");
    renderQuestion();
  }

  function renderQuestion() {
    var q = round[index];
    picks = {};
    micStop();
    micMsg("");
    if (synth) synth.cancel();
    $("progress").textContent = (index + 1) + " / " + round.length;
    $("prompt-label").textContent = q.label;

    var prompt = $("prompt");
    prompt.className = "prompt " + q.promptClass;
    prompt.innerHTML = "";
    if (q.kind === "listen") {
      var play = el("button", "play-big", "🔊 Play");
      play.addEventListener("click", function () { speak(q.item.term, true, 0.8); });
      var slow = el("button", "btn link", "Play slower");
      slow.addEventListener("click", function () { speak(q.item.term, true, 0.5); });
      prompt.appendChild(play);
      prompt.appendChild(slow);
      if (!synth) prompt.appendChild(el("p", "feedback ko", "Your browser has no speech voices, this exercise needs them."));
      setTimeout(function () { speak(q.item.term, true, 0.8); }, 250);
    } else {
      prompt.textContent = q.prompt;
    }

    $("prompt-ipa").textContent = slashes(q.promptIpa);
    $("prompt-ipa").classList.toggle("hidden", !q.promptIpa);

    var sp = $("btn-speak-prompt");
    sp.classList.toggle("hidden", !synth || !q.speakPrompt);
    sp.onclick = function () { speak(q.item.term, true); };
    if (q.speakPrompt) speak(q.item.term);

    var groups = $("groups");
    groups.innerHTML = "";
    q.groups.forEach(function (g) {
      groups.appendChild(el("h2", null, g.title));
      var box = el("div", "options" + (g.wide ? " grid2" : "") + (g.three ? " grid3" : "") + (g.ipa ? " ipa-options" : "") + (g.pics ? " pic-options" : ""));
      box.id = "group-" + g.key;
      g.options.forEach(function (text) {
        var b = el("button", "option" + (g.ipa ? " ipa" : "") + (g.pics ? " pic" : ""), text);
        b.addEventListener("click", function () {
          picks[g.key] = text;
          each(box.children, function (c) { c.classList.toggle("selected", c === b); });
          $("btn-check").disabled = q.groups.some(function (x) { return !picks[x.key]; });
        });
        box.appendChild(b);
      });
      groups.appendChild(box);
    });

    $("feedback").textContent = "";
    $("feedback").className = "feedback";
    $("example").classList.add("hidden");
    $("btn-check").disabled = true;
    $("btn-check").classList.remove("hidden");
    $("btn-next").classList.add("hidden");
  }

  function listenLine(text, ipa, cls, rate) {
    var line = el("div", "ex-line " + (cls || ""));
    line.appendChild(speakButton(text, rate));
    line.appendChild(el("span", null, text));
    if (ipa) line.appendChild(el("span", "ipa ex-ipa", slashes(ipa)));
    return line;
  }

  function check() {
    var q = round[index];
    var res = { item: q.item, q: q, total: q.groups.length, right: 0, failed: [] };

    q.groups.forEach(function (g) {
      var chosen = picks[g.key];
      if (chosen === g.correct) res.right++; else res.failed.push(g.key);
      each($("group-" + g.key).children, function (c) {
        c.disabled = true;
        c.classList.remove("selected");
        if (c.textContent === g.correct) c.classList.add("correct");
        else if (c.textContent === chosen) c.classList.add("wrong");
      });
    });
    results.push(res);

    var stats = load(deck.statsKey, {});
    var ms = stats[card.mode] || (stats[card.mode] = {});
    var s = ms[q.item.id] || (ms[q.item.id] = { ok: 0, ko: 0 });
    if (res.failed.length === 0) s.ok++; else s.ko++;
    save(deck.statsKey, stats);

    var fb = $("feedback");
    if (res.failed.length === 0) {
      fb.textContent = "Well done! That's correct.";
      fb.className = "feedback ok";
    } else {
      var names = { meaning: "the meaning", sentence: "the sentence", term: "the " + deck.noun,
                    ipa: "the transcription", word: "the word", pic: "the picture",
                    form: card.form === "past" ? "the past simple" : "the past participle" };
      fb.textContent = "You missed " + res.failed.map(function (k) { return names[k]; }).join(" and ") +
        ". The right answer is in green.";
      fb.className = "feedback ko";
    }

    // "Listen" box: the right answer with IPA (+ example sentence or tip)
    var ex = $("example");
    ex.innerHTML = "";
    ex.appendChild(el("span", "ex-label", "Listen"));
    if (q.kind === "listen") {
      // compare all the similar words
      q.item.set.forEach(function (w) {
        ex.appendChild(listenLine(w.term, w.ipa, w.term === q.item.term ? "ex-term" : "ex-other", 0.8));
      });
    } else {
      var termLine = listenLine(q.item.term, q.item.ipa, "ex-term", q.kind === "w2ipa" ? 0.8 : 0.9);
      if (q.item.pic && (q.kind === "pic2t" || q.kind === "t2pic")) {
        termLine.insertBefore(el("span", "ex-pic pic", q.item.pic), termLine.firstChild.nextSibling);
        termLine.appendChild(el("span", "ex-meaning", "— " + q.item.es));
      }
      ex.appendChild(termLine);
      if (q.example) ex.appendChild(listenLine(q.example, null, "ex-sent"));
      if (q.kind === "form") {
        var it = q.item;
        var forms = el("div", "ex-line ex-forms");
        forms.appendChild(speakButton(it.term + ", " + it.past + ", " + it.pp, 0.8));
        forms.appendChild(el("span", null, it.term + " – " + it.past + " – " + it.pp));
        forms.appendChild(el("span", "ex-meaning", "(" + it.es + ")"));
        ex.appendChild(forms);
        // regular = past and participle are the same and end in -ed (dropped, studied); led / fed are not
        var regular = it.pp === it.past && /ed$/.test(it.past) && it.past.length > it.term.length;
        var note = regular ? "Regular verb: it ends in -ed." : "Irregular verb: learn it by heart.";
        it.alts.forEach(function (a) {
          note += a === it.past ? " The past participle can also be \"" + a + "\" (British or less common)."
                                : " \"" + a + "\" is also correct (British or less common).";
        });
        ex.appendChild(el("p", "ex-tip", "💡 " + note));
      }
    }
    if (q.kind === "w2ipa" || q.kind === "listen") ex.appendChild(el("p", "ex-tip", "💡 " + q.detail));
    ex.classList.remove("hidden");

    // Always say the right answer out loud, even after a mistake
    speak(q.item.term, q.kind === "listen", q.kind === "w2ipa" || q.kind === "listen" ? 0.8 : 0.9);

    $("btn-check").classList.add("hidden");
    var next = $("btn-next");
    next.textContent = index === round.length - 1 ? "See results" : "Next";
    next.classList.remove("hidden");
    next.focus();
  }

  function nextQuestion() {
    index++;
    if (index < round.length) renderQuestion();
    else renderEnd();
  }

  function renderEnd() {
    var points = 0, max = 0;
    var list = $("summary");
    list.innerHTML = "";
    results.forEach(function (r) {
      points += r.right;
      max += r.total;
      var li = el("li");
      var icon = r.right === r.total ? "✅" : (r.right > 0 ? "🟡" : "❌");
      li.appendChild(el("span", null, icon + " "));
      li.appendChild(speakButton(r.item.term));
      if (r.item.pic && (r.q.kind === "pic2t" || r.q.kind === "t2pic")) li.appendChild(el("span", "pic sum-pic", r.item.pic + " "));
      li.appendChild(el("span", "pv", r.item.term));
      if (r.item.ipa) li.appendChild(el("span", "ipa sum-ipa", " " + slashes(r.item.ipa)));
      li.appendChild(el("span", "meaning", " — " + r.q.detail));
      if (r.q.example) li.appendChild(el("span", "ex", r.q.example));
      list.appendChild(li);
    });
    $("score-title").textContent = "Score: " + points + " / " + max;
    $("btn-repeat").textContent = "Repeat the same " + round.length + " " + deck.noun + "s";
    show("screen-end");
  }

  // ---------- Basta! game ----------
  // Random letter + 10 seconds: type as many valid English words as possible.
  var GAME_SECONDS = 10;
  var GAME_LETTERS = "abcdefghijklmnoprstuvw"; // q, x, y, z left out: too few words for 10 seconds
  var BEST_KEY = "basta_best";
  var DICT = null;  // Set of words, built the first time the game opens
  var game = { letter: "", valid: [], invalid: [], start: 0, running: false, raf: 0 };

  function dict() {
    if (!DICT) DICT = new Set((window.DICT_WORDS || "").split(" "));
    return DICT;
  }

  function bestScores() { return load(BEST_KEY, { overall: 0, letters: {} }); }

  function openGame() {
    $("title").textContent = "Basta! (Game)";
    var best = bestScores();
    $("game-best").textContent = best.overall ? "Your best score: " + best.overall + " words." : "";
    $("game-intro").classList.remove("hidden");
    $("game-play").classList.add("hidden");
    $("game-end").classList.add("hidden");
    show("screen-game");
    dict();
  }

  function startGame() {
    var letters = GAME_LETTERS.replace(game.letter, "");
    game.letter = letters.charAt(Math.floor(Math.random() * letters.length));
    game.valid = [];
    game.invalid = [];
    $("game-letter").textContent = game.letter.toUpperCase();
    $("game-score").textContent = "0";
    $("game-words").innerHTML = "";
    $("game-msg").textContent = "";
    $("game-msg").className = "game-msg";
    $("game-intro").classList.add("hidden");
    $("game-end").classList.add("hidden");
    $("game-play").classList.remove("hidden");
    var input = $("game-input");
    input.value = "";
    input.disabled = false;
    input.focus();
    speak(game.letter.toUpperCase());
    game.start = performance.now();
    game.running = true;
    tick();
  }

  function tick() {
    if (!game.running) return;
    var left = Math.max(0, GAME_SECONDS - (performance.now() - game.start) / 1000);
    $("game-time").textContent = left.toFixed(1);
    $("game-time").classList.toggle("urgent", left <= 3);
    $("timer-fill").style.width = (left / GAME_SECONDS * 100) + "%";
    if (left <= 0) { endGame(); return; }
    game.raf = requestAnimationFrame(tick);
  }

  // text: a word said with the voice. Without it, the word comes from the input box.
  function submitWord(text) {
    var input = $("game-input");
    var w = (text != null ? text : input.value).trim().toLowerCase();
    if (text == null) input.value = "";
    if (!w) return;
    var msg = $("game-msg");
    var reason = null;
    if (w.charAt(0) !== game.letter) reason = "must start with " + game.letter.toUpperCase();
    else if (game.valid.indexOf(w) !== -1) reason = "already used";
    else if (!/^[a-z]+$/.test(w) || w.length < 2 || !dict().has(w)) reason = "not in the dictionary";

    if (reason) {
      if (game.invalid.every(function (x) { return x.w !== w; })) game.invalid.push({ w: w, reason: reason });
      msg.textContent = "✗ " + w + ": " + reason;
      msg.className = "game-msg ko";
      input.classList.remove("shake");
      void input.offsetWidth; // restart the animation
      input.classList.add("shake");
      return;
    }
    game.valid.push(w);
    $("game-score").textContent = game.valid.length;
    msg.textContent = "✓ " + w;
    msg.className = "game-msg ok";
    var li = el("li", null, w);
    $("game-words").insertBefore(li, $("game-words").firstChild);
  }

  function endGame() {
    if (!game.running) return;
    // a word still being typed when time runs out also counts
    if ($("game-input").value.trim()) submitWord();
    game.running = false;
    cancelAnimationFrame(game.raf);
    micStop();
    $("game-input").disabled = true;
    $("game-time").textContent = "0.0";
    $("timer-fill").style.width = "0%";

    var n = game.valid.length;
    var L = game.letter.toUpperCase();
    var best = bestScores();
    var prevLetter = best.letters[game.letter] || 0;
    var notes = [];
    if (n > best.overall) { if (best.overall) notes.push("🏆 New record! (before: " + best.overall + ")"); best.overall = n; }
    else notes.push("Your record: " + best.overall + " words.");
    if (n > prevLetter) best.letters[game.letter] = n;
    if (prevLetter) notes.push("Best with " + L + ": " + Math.max(prevLetter, n) + ".");
    save(BEST_KEY, best);

    $("game-result").textContent = "Time's up! Letter " + L + ": " + n + (n === 1 ? " word" : " words");
    $("game-record").textContent = notes.join(" ");

    var list = $("game-valid");
    list.innerHTML = "";
    if (!n) list.appendChild(el("li", "muted", "No valid words this time."));
    game.valid.forEach(function (w) {
      var li = el("li");
      li.appendChild(speakButton(w));
      li.appendChild(el("span", "pv", w));
      var ipa = ipaOf(w);
      if (ipa) li.appendChild(el("span", "ipa sum-ipa", " " + slashes(ipa)));
      list.appendChild(li);
    });

    var inv = $("game-invalid");
    inv.innerHTML = "";
    game.invalid.forEach(function (x) { inv.appendChild(el("li", null, x.w + " — " + x.reason)); });
    $("game-invalid-box").classList.toggle("hidden", !game.invalid.length);

    // Ideas: words from the app's own lessons that start with this letter
    var pool = [];
    VERB_ITEMS.forEach(function (it) { pool.push(it.term); });
    HARD_ITEMS.forEach(function (it) { pool.push(it.term.toLowerCase()); });
    LISTEN_ITEMS.forEach(function (it) { pool.push(it.term.toLowerCase()); });
    pool = pool.filter(function (w, i) {
      return w.charAt(0) === game.letter && pool.indexOf(w) === i && game.valid.indexOf(w) === -1;
    });
    var ideas = $("game-ideas");
    ideas.innerHTML = "";
    shuffle(pool).slice(0, 10).forEach(function (w) {
      var chip = el("button", "chip", "🔊 " + w);
      chip.addEventListener("click", function () { speak(w, true); });
      ideas.appendChild(chip);
    });

    $("game-play").classList.add("hidden");
    $("game-end").classList.remove("hidden");
  }

  // ---------- Voice answers (speech recognition) ----------
  // Tap 🎤 and say the answer, or its number ("one", "two"…). In Chrome for Android the audio
  // is turned into text by Google's speech service, so this part needs internet.
  // Hands-free chain: after a voice action the mic opens again by itself (when the app stops talking).
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var mic = { rec: null, onEnd: null, gameOn: false, msgTimer: 0 };
  if (SR) document.body.classList.add("has-mic");

  function micMsg(text, cls, keep) {
    var m = $("mic-msg");
    clearTimeout(mic.msgTimer);
    m.textContent = text;
    m.className = "mic-msg" + (cls ? " " + cls : "") + (text ? "" : " hidden");
    if (text && !keep) mic.msgTimer = setTimeout(function () { if (!mic.rec) m.classList.add("hidden"); }, 5000);
  }

  function setMicUi(on) { $("btn-mic").classList.toggle("on", on); }

  var MIC_ERRORS = {
    "not-allowed": "Microphone blocked. Allow it in the browser settings for this app.",
    "service-not-allowed": "Microphone blocked. Allow it in the browser settings for this app.",
    "network": "Voice recognition needs an internet connection.",
    "no-speech": "I didn't hear anything. Tap 🎤 and try again.",
    "audio-capture": "No microphone found.",
    "language-not-supported": "This language is not available for voice recognition on this device."
  };

  // onAlts(list of possible transcripts) is called for every finished phrase
  function micStart(lang, continuous, onAlts, onEnd) {
    micStop();
    if (synth) synth.cancel();
    var r = new SR();
    r.lang = lang;
    r.continuous = !!continuous;
    r.interimResults = false;
    r.maxAlternatives = 5;
    r.onresult = function (ev) {
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        if (!ev.results[i].isFinal) continue;
        var alts = [];
        for (var j = 0; j < ev.results[i].length; j++) alts.push(ev.results[i][j].transcript);
        if (mic.rec === r) onAlts(alts);
      }
    };
    r.onerror = function (ev) {
      if (ev.error === "aborted") return;
      micMsg(MIC_ERRORS[ev.error] || "Voice error: " + ev.error, "ko");
      if (ev.error !== "no-speech") mic.gameOn = false;
    };
    r.onend = function () {
      if (mic.rec !== r) return;
      mic.rec = null;
      setMicUi(false);
      if (onEnd) onEnd();
    };
    mic.rec = r;
    try { r.start(); setMicUi(true); }
    catch (e) { mic.rec = null; micMsg("Could not start the microphone.", "ko"); }
  }

  function micStop() {
    mic.gameOn = false;
    if (!mic.rec) return;
    var r = mic.rec;
    mic.rec = null;
    try { r.abort(); } catch (e) { /* already stopped */ }
    setMicUi(false);
  }

  // Wait until the app stops talking, so the mic doesn't hear the app itself
  function afterSpeech(fn) {
    var t0 = Date.now();
    (function wait() {
      if (synth && (synth.speaking || synth.pending) && Date.now() - t0 < 8000) { setTimeout(wait, 150); return; }
      setTimeout(fn, 300);
    })();
  }

  // ---- Matching what was said ----
  function norm(s) {
    return String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[’`]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  }
  var NUMBERS = {
    "1": 1, "one": 1, "won": 1, "first": 1, "uno": 1, "primero": 1, "primera": 1,
    "2": 2, "two": 2, "to": 2, "too": 2, "second": 2, "dos": 2, "segundo": 2, "segunda": 2,
    "3": 3, "three": 3, "tree": 3, "third": 3, "tres": 3, "tercero": 3, "tercera": 3,
    "4": 4, "four": 4, "for": 4, "fourth": 4, "cuatro": 4, "cuarto": 4, "cuarta": 4
  };
  function numberOf(t) {
    t = norm(t).replace(/^(the |la |el )?(number |option |numero |opcion |answer )?/, "");
    return NUMBERS[t] || 0;
  }
  function said(alts, words) {
    var re = new RegExp("\\b(" + words.join("|") + ")\\b");
    return alts.some(function (a) { return re.test(norm(a)); });
  }
  function levenshtein(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++)
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  // 0..1: how close the transcript is to an option (letters, or shared words for long sentences)
  function closeness(t, o) {
    if (!t || !o) return 0;
    var byLetters = 1 - levenshtein(t, o) / Math.max(t.length, o.length);
    var ow = o.split(" "), tw = t.split(" ");
    var shared = ow.filter(function (w) { return tw.indexOf(w) !== -1; }).length;
    var byWords = ow.length > 2 ? 0.95 * shared / Math.max(ow.length, tw.length) : 0;
    return Math.max(byLetters, byWords);
  }

  // Returns the option text that was chosen, or null
  function matchOption(g, alts) {
    var opts = g.options, normed = opts.map(norm), i, k;
    var textOk = !g.ipa && !g.pics; // IPA and pictures: only by number
    if (textOk) {
      for (k = 0; k < alts.length; k++) {
        i = normed.indexOf(norm(alts[k]));
        if (i !== -1) return opts[i];
      }
    }
    for (k = 0; k < alts.length; k++) {
      var n = numberOf(alts[k]);
      if (n && n <= opts.length) return opts[n - 1];
    }
    if (!textOk) return null;
    // best score of each option over all the guesses; it must be clearly better than the runner-up
    var scores = normed.map(function (o) {
      return Math.max.apply(null, alts.map(function (a) { return closeness(norm(a), o); }));
    });
    var order = scores.map(function (s, idx) { return idx; }).sort(function (a, b) { return scores[b] - scores[a]; });
    var top = scores[order[0]], runner = order.length > 1 ? scores[order[1]] : 0;
    return top >= 0.6 && top - runner >= 0.08 ? opts[order[0]] : null;
  }

  function pickOption(g, text) {
    each($("group-" + g.key).children, function (b) { if (b.textContent === text) b.click(); });
  }

  // ---- Per screen ----
  function micForScreen() {
    if (!SR) return;
    if (current === "screen-quiz") quizVoice();
    else if (current === "screen-end") endVoice();
    else if (current === "screen-game") gameVoice();
  }

  function quizVoice() {
    var q = round[index];
    var answered = $("btn-check").classList.contains("hidden");
    if (answered) {
      micMsg("🎤 Say \"next\" (or \"repeat\")", "on", true);
      micStart("en-US", false, function (alts) {
        if (said(alts, ["next", "continue", "siguiente", "okay", "ok", "results", "go on"])) { nextQuestion(); afterSpeech(micForScreen); }
        else if (said(alts, ["repeat", "again", "listen", "repite", "otra vez"])) { speak(q.item.term, true); afterSpeech(micForScreen); }
        else micMsg("Heard \"" + alts[0] + "\". Say \"next\" or tap Next.", "ko");
      });
      return;
    }
    var g = q.groups.filter(function (x) { return !picks[x.key]; })[0] || q.groups[q.groups.length - 1];
    var spanish = g.key === "meaning" && card.lang === "es";
    var how = g.ipa || g.pics ? "say its number (1–" + g.options.length + ")" : "say the answer or its number";
    micMsg("🎤 " + g.title + " — " + how, "on", true);
    micStart(spanish ? "es-ES" : "en-US", false, function (alts) {
      var choice = matchOption(g, alts);
      if (choice) {
        pickOption(g, choice);
        micMsg("Heard \"" + alts[0] + "\" → " + choice, "ok");
        var allPicked = q.groups.every(function (x) { return picks[x.key]; });
        if (allPicked) setTimeout(function () { check(); afterSpeech(micForScreen); }, 600);
        else setTimeout(quizVoice, 400); // next group (e.g. the sentence)
        return;
      }
      if (said(alts, ["check", "comprobar"]) && !$("btn-check").disabled) { check(); afterSpeech(micForScreen); return; }
      if (said(alts, ["slower", "slow", "despacio"])) { speak(q.item.term, true, 0.5); afterSpeech(quizVoice); return; }
      if (said(alts, ["repeat", "again", "listen", "play", "repite", "otra vez"])) { speak(q.item.term, true, q.kind === "listen" ? 0.8 : 0.9); afterSpeech(quizVoice); return; }
      micMsg("Heard \"" + alts[0] + "\", but it isn't one of the options. Tap 🎤 and try again, or say the number.", "ko");
    });
  }

  function endVoice() {
    micMsg("🎤 Say \"yes\" (10 more), \"repeat\" (same ones) or \"no\" (menu)", "on", true);
    micStart("en-US", false, function (alts) {
      if (said(alts, ["repeat", "same", "again", "repetir", "otra vez"])) { startRound(null, true); afterSpeech(micForScreen); }
      else if (said(alts, ["no", "menu", "back", "stop", "salir"])) show("screen-deck");
      else if (said(alts, ["yes", "more", "continue", "yeah", "si", "sure"])) { startRound(); afterSpeech(micForScreen); }
      else micMsg("Heard \"" + alts[0] + "\". Say yes, repeat or no.", "ko");
    });
  }

  function gameVoice() {
    if (game.running) {
      if (mic.rec) { micStop(); micMsg("Microphone off"); return; }
      // Android ends a continuous session after a short pause: start it again while the game runs
      var listen = function () {
        micStart("en-US", true, function (alts) {
          // the best guess, unless only another guess has words with the right letter
          var pick = [alts[0]].concat(alts).filter(function (a) {
            return norm(a).split(" ").some(function (w) { return w.charAt(0) === game.letter; });
          })[0];
          if (!pick) { $("game-msg").textContent = "🎤 heard \"" + alts[0] + "\""; $("game-msg").className = "game-msg ko"; return; }
          norm(pick).split(" ").forEach(function (w) {
            if (w.charAt(0) === game.letter && game.running) submitWord(w);
          });
        }, function () { if (game.running && mic.gameOn) listen(); });
        mic.gameOn = true; // after micStart, which resets it
      };
      listen();
      micMsg("🎤 Say words that start with " + game.letter.toUpperCase() + "!", "on", true);
      return;
    }
    var ended = !$("game-end").classList.contains("hidden");
    micMsg(ended ? "🎤 Say \"yes\" (play again) or \"no\" (menu)" : "🎤 Say \"start\"", "on", true);
    micStart("en-US", false, function (alts) {
      if (said(alts, ["start", "go", "yes", "again", "play", "yeah", "si", "empezar"])) { startGame(); afterSpeech(gameVoice); }
      else if (ended && said(alts, ["no", "menu", "back", "stop"])) show("screen-home");
      else micMsg("Heard \"" + alts[0] + "\". Say \"start\".", "ko");
    });
  }

  // ---------- Events ----------
  each(document.querySelectorAll("[data-deck]"), function (b) {
    b.addEventListener("click", function () { deck = DECKS[b.dataset.deck]; show("screen-deck"); });
  });

  each(document.querySelectorAll("[data-screen]"), function (b) {
    b.addEventListener("click", function () { if (b.dataset.screen === "game") openGame(); });
  });

  function goBack() {
    if (current === "screen-quiz" && !confirm("Leave this round? Your answers in this round won't be summarized.")) return;
    if (synth) synth.cancel();
    if (game.running) { game.running = false; cancelAnimationFrame(game.raf); }
    show(current === "screen-deck" || current === "screen-game" ? "screen-home" : "screen-deck");
  }
  $("btn-back").addEventListener("click", goBack);
  $("btn-game-start").addEventListener("click", startGame);
  $("btn-game-again").addEventListener("click", startGame);
  $("btn-game-menu").addEventListener("click", function () { show("screen-home"); });
  // A form submit works with every Android keyboard (some never send a real "Enter" keydown)
  $("game-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    if (game.running) submitWord();
    $("game-input").focus();
  });
  // Tapping OK must not close the on-screen keyboard
  each(document.querySelectorAll(".game-ok"), function (b) {
    b.addEventListener("mousedown", function (ev) { ev.preventDefault(); });
    b.addEventListener("touchstart", function (ev) { ev.preventDefault(); if (game.running) submitWord(); }, { passive: false });
  });

  // ---------- Install as an app (Android / Chrome) ----------
  var installEvent = null;
  window.addEventListener("beforeinstallprompt", function (ev) {
    ev.preventDefault();
    installEvent = ev;
    $("install-bar").classList.remove("hidden");
  });
  $("btn-install").addEventListener("click", function () {
    if (!installEvent) return;
    installEvent.prompt();
    installEvent.userChoice.then(function () { installEvent = null; $("install-bar").classList.add("hidden"); });
  });
  window.addEventListener("appinstalled", function () { $("install-bar").classList.add("hidden"); });
  $("btn-sound").addEventListener("click", function () {
    soundOn = !soundOn;
    save(SOUND_KEY, soundOn);
    if (!soundOn && synth) synth.cancel();
    renderSoundToggle();
  });
  $("btn-mic").addEventListener("click", function () {
    if (mic.rec && current !== "screen-game") { micStop(); micMsg("Microphone off"); return; }
    micForScreen();
  });
  $("btn-check").addEventListener("click", check);
  $("btn-next").addEventListener("click", nextQuestion);
  $("btn-yes").addEventListener("click", function () { startRound(); });
  $("btn-repeat").addEventListener("click", function () { startRound(null, true); });
  $("btn-no").addEventListener("click", function () { show("screen-deck"); });
  $("btn-reset").addEventListener("click", function () {
    if (confirm("Delete all saved progress for " + deck.name + " (every mode)?")) {
      deck.sections.forEach(function (sec) {
        sec.cards.forEach(function (c) { if (c.mode) localStorage.removeItem(deck.seenPrefix + c.mode); });
      });
      localStorage.removeItem(deck.statsKey);
      renderDeckMenu();
    }
  });

  renderSoundToggle();
  show("screen-home");
})();
