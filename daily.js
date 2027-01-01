(() => {
  "use strict";

  const app = window.LifeRPGApp;
  if (!app?.getState || !app?.saveState) {
    console.error("Life RPG Daily Briefing could not initialize because LifeRPGApp is unavailable.");
    return;
  }

  const SCHEMA = 10;
  const SHADOW_KEY = "life-rpg-daily-planner-shadow-v1";
  const MAX_DAY_HISTORY = 120;
  const MAX_COMPANION_HISTORY = 45;
  const MAX_REROLL_MEMORY = 180;
  const MAX_BATCHES_PER_DAY = 3;
  // P4a: individual bonuses and one optional complete-plan bonus; legacy days stay frozen.
  // Native activity rewards remain the only source of XP, skills and Story Energy.
  const PICK_BONUS_COINS = 9;
  const PLAN_CLEAR_COINS = 30;
  const MAX_PICK_BONUSES = 3;
  const LEGACY_LOADOUT_IDS = new Set(["q-work-focus", "q-home-clean", "q-recovery-gaming"]);

  const SLOTS = {
    focus: {
      icon: "🎯",
      kicker: "ANCHOR",
      title: "Worth doing today",
      className: "focus",
      role: "anchor"
    },
    joy: {
      icon: "🌸",
      kicker: "CARE",
      title: "Protect some actual life",
      className: "joy",
      role: "care"
    },
    gentle: {
      icon: "✨",
      kicker: "OPTIONAL",
      title: "Only if capacity remains",
      className: "gentle",
      role: "optional"
    }
  };

  const LABELS = {
    mood: { rough: "Rough", meh: "Meh", okay: "Okay", good: "Good", great: "Great" },
    sleep: { bad: "Bad", meh: "Meh", fine: "Fine", great: "Great" },
    energy: { fumes: "Running on fumes", low: "Low", okay: "Okay", lots: "Lots" },
    stress: { calm: "Calm", light: "Light", medium: "Noticeable", high: "High", overload: "Overloaded" },
    time: { none: "Almost none", little: "A little", decent: "A decent amount", plenty: "Plenty" },
    obligations: { help: "Packed / very heavy", busy: "Busy", normal: "Normal", open: "Pretty open" },
    physicalImpact: { none: "No physical issue", mild: "Mild", moderate: "Noticeable", strong: "Strong" }
  };

  const VALUE = {
    mood: { rough: 0, meh: 1, okay: 2, good: 3, great: 4 },
    sleep: { bad: 0, meh: 1, fine: 2, great: 3 },
    energy: { fumes: 0, low: 1, okay: 2, lots: 3 },
    stress: { calm: 0, light: 1, medium: 2, high: 3, overload: 4 },
    time: { none: 0, little: 1, decent: 2, plenty: 3 },
    obligations: { help: 0, busy: 1, normal: 2, open: 3 }
  };

  const TIME_BUDGET = { none: 12, little: 30, decent: 65, plenty: 130 };
  const PRIORITY_SCORE = { "Must Do": 3.3, Main: 2.5, "Low Energy": 1.3, Optional: 0.7, Bonus: 0.2 };
  const DEMAND_BY_REALM = { Recovery: 0.35, Hobbies: 0.8, Home: 1.1, Japanese: 1.55, Knowledge: 1.65, Health: 1.85, Work: 2.15 };
  const CONVERSATION_STEPS = ["mood", "sleep", "energy", "physicalImpact", "symptoms", "illness", "sickLeave", "sickLeaveWhy", "stress", "time", "obligations", "gentle"];

  const HEALTH_LABELS = {
    impact: { none: "No physical issue", mild: "Mild", moderate: "Noticeable", strong: "Strong" },
    symptoms: {
      headache: "Headache / migraine",
      backPain: "Back pain",
      neckShoulderPain: "Neck & shoulder pain",
      stomachPain: "Stomach / abdominal pain",
      periodCramps: "Period cramps",
      muscleSoreness: "Muscle soreness",
      exhaustion: "General exhaustion",
      fatigue: "Fatigue / sleepiness",
      coldFlu: "Cold / flu symptoms",
      nausea: "Nausea",
      other: "Other"
    },
    illness: { yes: "Yes — I feel sick", no: "No — symptoms, but not sick" },
    sickLeave: { yes: "Called in sick", no: "Worked / did not call in", "not-needed": "No sick note needed today" },
    sickLeaveWhy: {
      manageable: "Symptoms felt manageable",
      pressure: "I felt I couldn't miss work",
      duties: "Work / appointments felt too important",
      remote: "I could work from home / flexibly",
      other: "Other reason"
    }
  };

  const HEALTH_COPY = {
    physicalImpact: { question: "Anything physical getting in the way today?", reactions: {
      none: "Nothing notable physically. Good to know.", mild: "Mild, but still real.",
      moderate: "Noticeable. That deserves some room today.", strong: "Strong. Okay — your body gets a real vote today."
    }},
    symptoms: { question: "What is your body dealing with? Pick everything that applies.", reactions: {} },
    illness: { question: "Does this feel like actually being sick, rather than just discomfort or soreness?", reactions: {
      yes: "Okay. Sick is sick. That changes what today can reasonably hold.", no: "Got it. Symptoms are there, but this does not feel like an illness day."
    }},
    sickLeave: { question: "Did you call in sick from work today?", reactions: {
      yes: "Okay. Then work and the fixed day are off the table.", no: "Okay. Then being sick and still working both count as real load today.",
      "not-needed": "Right. No sick call was needed today."
    }},
    sickLeaveWhy: { question: "What made you decide not to call in sick?", reactions: {
      manageable: "Makes sense. The context is enough; no verdict needed.", pressure: "That pressure matters too.",
      duties: "Got it. It felt like too much depended on you being there.", remote: "Okay. Flexibility changed the decision, even if being sick still costs energy.", other: "Okay. Keeping the context without judging it."
    }}
  };

  const CHECKIN_HEALTH_COPY = {
    luca: {
      physicalImpact: { question: "Anything physical going on that I need to be honest about?", reactions: {
        none: "Nothing notable. Great.", mild: "Mild. Still real, still allowed to count.",
        moderate: "Yeah, that's noticeable. I should stop mentally pricing it at zero.", strong: "Okay. Strong is strong. Today is not a normal-capacity day."
      }},
      symptoms: { question: "What exactly is my body dealing with?", reactions: {} },
      illness: { question: "Does this feel like I'm actually sick, not just sore or uncomfortable?", reactions: {
        yes: "Yep. Sick day. I do not need a courtroom argument about whether it qualifies.", no: "Okay. Symptoms, but not sick-sick. Still useful to name it."
      }},
      sickLeave: { question: "Did I call in sick today?", reactions: {
        yes: "Yes. Good. Then work and appointments are cancelled, and I can stop mentally reserving space for them.",
        no: "No. Then I need to remember that being ill and working at the same time is already a lot.",
        "not-needed": "No call needed. Fine. Nothing to justify."
      }},
      sickLeaveWhy: { question: "Why did I decide to work anyway?", reactions: {
        manageable: "Because it felt manageable. Noted.", pressure: "Because I felt like I couldn't miss it. That's important context.",
        duties: "Because the duties felt hard to drop. Also context, not a moral achievement.", remote: "Because I could do it flexibly. Okay.", other: "Other reason. Fine. I know what I mean."
      }}
    },
    mina: {
      physicalImpact: { question: "Okay, body check too — anything making today harder physically?", reactions: {
        none: "Okayyy, body is not adding bonus drama today. Love that.", mild: "Mild, but annoying still counts, babe.",
        moderate: "Yeah, that's not background noise anymore. Be nice to yourself about it.", strong: "Oh, absolutely not. If your body is yelling, we listen."
      }},
      symptoms: { question: "What kind of rude little body nonsense are we dealing with? Pick whatever fits.", reactions: {} },
      illness: { question: "Does this feel like actually sick-sick, or more like your body is just being rude?", reactions: {
        yes: "Sick-sick. Got it. No pretending you're secretly fine because that's more convenient.", no: "Okay, not sick-sick. Still not imaginary, though."
      }},
      sickLeave: { question: "And did you call in sick?", reactions: {
        yes: "Good. Then work is cancelled. You're sick. You get to have an actual sick day, babe.",
        no: "Okay. Then please remember you're doing the hard-mode version of today already.",
        "not-needed": "No call needed today? Easy. Nothing to defend."
      }},
      sickLeaveWhy: { question: "Okay, what made you decide to work anyway?", reactions: {
        manageable: "Fair. It felt manageable to you.", pressure: "Ugh. The 'I can't possibly miss work' feeling. Yeah, that matters.",
        duties: "Got it. Too many things felt like they were depending on you.", remote: "Okay, flexibility made it feel possible.", other: "Gotcha. You know the context better than a checkbox does."
      }}
    },
    kirishima: {
      physicalImpact: { question: "Anything physical going on too? Headache, aches, sick — whatever's making the day harder?", reactions: {
        none: "Nice. At least your body's not piling on today.", mild: "Okay. Mild doesn't mean fake. Still worth taking seriously.",
        moderate: "Yeah, that's enough to wear you down. Don't shrug it off just because you can still function.", strong: "That's rough. If your body's hitting you that hard, you don't need to prove anything on top of it."
      }},
      symptoms: { question: "What are you dealing with physically? Pick whatever fits — no need to make it sound better than it is.", reactions: {} },
      illness: { question: "Does it feel like you're actually sick today?", reactions: {
        yes: "Okay. Then you're sick. That's reason enough to take the day seriously.", no: "Got it. Not actually sick, but your body's still asking for some consideration."
      }},
      sickLeave: { question: "Did you call in sick from work?", reactions: {
        yes: "Good. Then work's off. You don't have to keep half the day reserved for stuff you already cancelled.",
        no: "Okay. Then just remember: being sick and still showing up is already a lot. You don't have to pretend it's a normal day too.",
        "not-needed": "No call needed today? Alright. Then that's one less thing hanging over you."
      }},
      sickLeaveWhy: { question: "What made you decide to work anyway?", reactions: {
        manageable: "Makes sense. You felt like you could handle it.", pressure: "Yeah... that 'I can't miss this' pressure can be heavy on its own.",
        duties: "Got it. You felt responsible for stuff that was hard to drop.", remote: "Okay. Being able to do it flexibly changes things a bit.", other: "Alright. You know what was behind the choice."
      }}
    },
    bakugo: {
      physicalImpact: { question: "Anything physically wrong today?", reactions: {
        none: "Good.", mild: "Mild isn't nothing. Account for it.", moderate: "That's enough to slow you down. Stop pretending it isn't.", strong: "Then you're not operating normally. End of discussion."
      }},
      symptoms: { question: "What is it? Pick what's actually going on.", reactions: {} },
      illness: { question: "You actually sick?", reactions: {
        yes: "Then you're sick. Quit trying to negotiate the definition.", no: "Fine. Not sick. Still doesn't mean the symptoms vanish."
      }},
      sickLeave: { question: "You call out?", reactions: {
        yes: "Good. Then work's cancelled. Stop leaving mental space for shit you're not doing.",
        no: "Tch. Fine. Then don't act like working sick costs the same as a normal day.",
        "not-needed": "Didn't need to. Fine."
      }},
      sickLeaveWhy: { question: "Why'd you go in anyway?", reactions: {
        manageable: "Thought you could handle it. Fine.", pressure: "Felt like you couldn't miss it. That's pressure, not free energy.",
        duties: "Stuff felt too important to drop. Got it.", remote: "Could do it flexibly. Fine.", other: "Whatever the reason was, remember it instead of rewriting the day later."
      }}
    }
  };

  const CHECKIN_COPY = {
    luca: {
      mood: {
        question: "Okay. Emotional weather report: how am I actually feeling?",
        reactions: {
          rough: "Rough. Noted. I do not need to argue myself into feeling better before the day can start.",
          meh: "Meh is a complete answer. No inspirational montage required.",
          okay: "Okay. Neutral territory is still territory.",
          good: "Good is nice. I am allowed to notice that without immediately asking what could ruin it.",
          great: "Oh. Actually great. Keeping that information instead of suspiciously interrogating it."
        }
      },
      sleep: {
        question: "And how did I actually sleep?",
        reactions: {
          bad: "Right. That explains some things. I am not pretending I slept eight perfect hours.",
          meh: "Not catastrophic. Also not exactly a glowing endorsement of the night.",
          fine: "Fine is useful. I can work with fine.",
          great: "Oh. Actual sleep. Nice. Let's not immediately spend all of it."
        }
      },
      energy: {
        question: "What is the battery situation, realistically?",
        reactions: {
          fumes: "Red battery icon. Understood. Friction needs to be very low today.",
          low: "Low. Not zero, but definitely not imaginary-high-energy-me either.",
          okay: "Okay is enough. I do not need to turn it into 'excellent' before I can start anything.",
          lots: "Huh. Actual energy. Useful information. Still not permission to spend all of it at once."
        }
      },
      stress: {
        question: "How loud is the stress / mental-load situation?",
        reactions: {
          calm: "Quiet brain. Suspicious, but welcome.",
          light: "Some background noise. Fine. I can account for that.",
          medium: "Noticeable. So transitions and decisions probably cost more than they look like.",
          high: "High. Then pretending everything is normal-sized would be stupid.",
          overload: "Okay. Too much. Fewer moving parts."
        }
      },
      time: {
        question: "How much of today is actually mine?",
        reactions: {
          none: "Basically none. Good to know before I hallucinate a free evening.",
          little: "A little. Small containers, then.",
          decent: "A decent amount. Enough room to choose instead of just react.",
          plenty: "Plenty, apparently. I should probably still leave some of it unclaimed."
        }
      },
      obligations: {
        question: "How heavy is the fixed load today?",
        reactions: {
          help: "Yep. That's a lot. Existing obligations already count as doing a lot.",
          busy: "Busy. So I should remember the day is already occupied.",
          normal: "Normal amount of life-admin. Manageable.",
          open: "Pretty open. Nice. Some actual breathing room."
        }
      },
      gentle: {
        question: "Last check: do I need to deliberately keep today gentle?",
        reactions: {
          yes: "Yes. Then gentle is the decision, not something I need to justify later.",
          no: "No special handling needed. Regular-sized day it is."
        }
      }
    },
    mina: {
      mood: {
        question: "Okay babe, emotional weather report. Where are we?",
        reactions: {
          rough: "Oof. Rough day energy. You do not have to make it cute for me.",
          meh: "Meh. Extremely valid weather condition.",
          okay: "Okay! Stable little middle zone. We take those.",
          good: "Good? Cute. Please actually let yourself have that.",
          great: "Ohhh, GREAT great? Okay, I love this for you."
        }
      },
      sleep: {
        question: "First practical thing: how did you sleep?",
        reactions: {
          bad: "Ugh, that's rough. Okay, we're not pretending that didn't happen.",
          meh: "Could've been worse, could've been way better. Noted.",
          fine: "Okay, decent. We can work with decent.",
          great: "Oh, look at you, actually rested. Love that for you."
        }
      },
      energy: {
        question: "How much battery are we actually working with?",
        reactions: {
          fumes: "Yep. Battery icon is RED red. No heroic nonsense, please.",
          low: "Low battery, heard. We are respecting the tiny battery.",
          okay: "Okay is useful! You do not need to magically become extra energetic first.",
          lots: "Oh? Actual battery? Dangerous. Please do not spend all of it before lunch."
        }
      },
      stress: {
        question: "And how spicy is the brain-noise situation?",
        reactions: {
          calm: "Peaceful?? Incredible. Nobody scare it away.",
          light: "A little buzzing. Manageable.",
          medium: "Okay, it's definitely taking up RAM.",
          high: "Yeah, no. That's a lot of background tabs.",
          overload: "Absolutely not. Your brain is already doing enough."
        }
      },
      time: {
        question: "How much of today is actually yours?",
        reactions: {
          none: "Oof. Then we are talking tiny pockets, not a secret free afternoon.",
          little: "A little is still yours. Protect a little.",
          decent: "Okay, that's real breathing room.",
          plenty: "Plenty? Cute. Please do not immediately donate all of it to obligations."
        }
      },
      obligations: {
        question: "How packed is the stuff you already have to do today?",
        reactions: {
          help: "Okay, wow. The pile is being RUDE. You do not need guilt as an extra accessory.",
          busy: "Busy. Got it. That's already a real day.",
          normal: "Normal amount of nonsense. Manageable.",
          open: "Pretty open? Okayyy. Love a little breathing room for you."
        }
      },
      gentle: {
        question: "Last one. Do you need me to officially declare this a gentle day?",
        reactions: {
          yes: "Done. Officially declared. No appeals, no guilt, tiny wins absolutely count.",
          no: "Cool. Regular day. Still banning the self-improvement spiral, though."
        }
      }
    },
    kirishima: {
      mood: {
        question: "Hey. How're you doing this morning — like, actually doing?",
        reactions: {
          rough: "Ah, man. Rough? Okay. You don't have to put on a good face for me.",
          meh: "Meh, huh? That's fair. Not every day starts strong.",
          okay: "Okay's okay. Seriously. You don't have to upgrade it into something impressive.",
          good: "Good! That's awesome. Let yourself enjoy having a decent day.",
          great: "Hell yeah, that's really good to hear."
        }
      },
      sleep: {
        question: "Did you get any decent sleep?",
        reactions: {
          bad: "Oof. That sucks. Be a little easier on yourself today, alright?",
          meh: "Could've been better. Okay — at least we know you're not starting at a hundred percent.",
          fine: "Nice. Not perfect, but solid enough.",
          great: "Oh, good! Actual proper sleep makes such a difference."
        }
      },
      energy: {
        question: "How're you feeling energy-wise? Still got some fuel in the tank?",
        reactions: {
          fumes: "Basically empty? Yeah, okay. Then small is good today. No shame in that.",
          low: "Low. Got it. You don't have to squeeze more out of yourself just because you wish it was higher.",
          okay: "Okay's good! That's enough to have a normal human day.",
          lots: "Nice! Just don't burn through all of it at once because it feels good to have some."
        }
      },
      stress: {
        question: "How much stuff is your brain carrying around right now?",
        reactions: {
          calm: "Nice. That's good. Enjoy the breathing room while it's there.",
          light: "A little in the background. Okay.",
          medium: "Yeah, that's enough to make everything feel heavier than it looks.",
          high: "That's a lot. You don't have to act like it isn't getting to you.",
          overload: "Okay, that's too much at once. Just getting through the day is enough right now."
        }
      },
      time: {
        question: "How much of the day do you actually get to keep for yourself?",
        reactions: {
          none: "Almost none? That's rough. Don't beat yourself up for not fitting another life into the gaps.",
          little: "A little. Hey, a little still counts.",
          decent: "That's some real room. Nice.",
          plenty: "Oh, nice. Leave some of it unscheduled too, okay? Just... have a day."
        }
      },
      obligations: {
        question: "How much stuff is already locked in today?",
        reactions: {
          help: "Whoa, okay. That's heavy. Getting through all that is already a lot.",
          busy: "Busy day. Got it. Be fair to yourself about how much that takes out of you.",
          normal: "Normal load. Alright, sounds manageable.",
          open: "Pretty open? Nice. It's good to have some space sometimes."
        }
      },
      gentle: {
        question: "Think you need a gentler day today?",
        reactions: {
          yes: "Yeah. Then give yourself one. Recovery isn't quitting — sometimes it's just what you need.",
          no: "Alright. Sounds like you're okay for a regular day. Still don't run yourself into the ground."
        }
      }
    },
    bakugo: {
      mood: {
        question: "Status. How bad is it?",
        reactions: {
          rough: "Rough. Fine. Call it what it is instead of wasting energy pretending otherwise.",
          meh: "Meh. Whatever. That's still an answer.",
          okay: "Okay. Usable.",
          good: "Good. Then stop waiting for a reason you're not allowed to feel good.",
          great: "Great? Hah. Don't waste it fighting yourself for no reason."
        }
      },
      sleep: {
        question: "Sleep?",
        reactions: {
          bad: "Shit. Then don't act like you're running normally today.",
          meh: "Could've been better. Remember that before you get pissed at yourself for being slower.",
          fine: "Fine. Good enough.",
          great: "Good. One problem you don't have today."
        }
      },
      energy: {
        question: "Battery?",
        reactions: {
          fumes: "Empty. So quit trying to spend energy you don't have.",
          low: "Low. Means you do less. Basic math.",
          okay: "Okay. Enough.",
          lots: "Plenty. Don't blow all of it before noon."
        }
      },
      stress: {
        question: "How overloaded is your head?",
        reactions: {
          calm: "Good. Keep it that way.",
          light: "Some noise. Fine.",
          medium: "Noticeable. Means stupid little decisions cost more. Remember that.",
          high: "High. Cut the unnecessary crap.",
          overload: "Too much. You're not fixing overload by pushing harder."
        }
      },
      time: {
        question: "How much time's actually yours?",
        reactions: {
          none: "None. Then quit pretending there are extra hours hiding somewhere.",
          little: "A little. Don't spend half of it deciding what to do with the other half.",
          decent: "Decent. Enough.",
          plenty: "Plenty. Doesn't mean every minute needs a job."
        }
      },
      obligations: {
        question: "What are you already stuck doing today?",
        reactions: {
          help: "Too much. That's already enough shit on your plate.",
          busy: "Busy. Fine. Don't pretend it's not.",
          normal: "Normal. Manageable.",
          open: "Open. Good. Maybe don't invent problems to fill it."
        }
      },
      gentle: {
        question: "Need the day kept light?",
        reactions: {
          yes: "Then keep it light. Decision made. Stop retrying the argument.",
          no: "Fine. Regular day. Still don't be an idiot about it."
        }
      }
    }
  };

  const els = {
    heroButton: byId("heroDailyBriefingButton"),
    mobileCard: byId("dailyMobileCheckinCard"),
    mobileButton: byId("dailyMobileCheckinButton"),
    mobileKicker: byId("dailyMobileCheckinKicker"),
    mobileTitle: byId("dailyMobileCheckinTitle"),
    mobileMeta: byId("dailyMobileCheckinMeta"),
    panel: byId("dailyBriefingPanel"),
    start: byId("dailyBriefingStart"),
    edit: byId("dailyBriefingEdit"),
    companion: byId("dailyCompanion"),
    state: byId("dailyBriefingState"),
    picks: byId("dailyPicks"),
    picksPanel: byId("dailyPicksPanel"),
    picksEmpty: byId("dailyPicksEmpty"),
    picksCount: byId("dailyPicksCount"),
    batchStatus: byId("dailyBatchStatus"),
    rebalance: byId("dailyRebalanceButton"),
    dialog: byId("dailyBriefingDialog"),
    form: byId("dailyBriefingForm"),
    dialogTitle: byId("dailyBriefingDialogTitle"),
    dialogCompanion: byId("dailyDialogCompanion"),
    close: byId("dailyBriefingClose"),
    cancel: byId("dailyBriefingCancel"),
    gentle: byId("dailyGentle"),
    loadNote: byId("dailyLoadNote"),
    conversationCounter: byId("dailyConversationCounter"),
    conversationDots: byId("dailyConversationDots"),
    conversationNext: byId("dailyConversationNext"),
    conversationBack: byId("dailyConversationBack"),
    swapDialog: byId("dailySwapDialog"),
    swapTitle: byId("dailySwapTitle"),
    swapCurrent: byId("dailySwapCurrent"),
    swapOptions: byId("dailySwapOptions"),
    swapClose: byId("dailySwapClose"),
    swapCancel: byId("dailySwapCancel"),
    swapSnooze: byId("dailySwapSnooze")
  };

  // Check-in dialogue is intentionally separate from Health Journal story opt-in.
  // Never query its private bridge or pass private answers/notes to another speaker.
  const SHARED_PLANNING_KEYS = new Set(["time", "obligations", "gentle"]);
  const PLANNING_QUESTIONS = {
    luca: {time:["How much time is actually mine?","What fits into the time I have?","How much of the day is unclaimed?"],obligations:["What is already on today's plate?","How much is already fixed?","How full is the calendar?"],gentle:["Do I want to keep things gentle?","Would a lighter plan suit today?","Should today stay deliberately small?"]},
    mina: {time:["How much time is yours today?","Is there any room for fun today?","What does your free time look like?"],obligations:["How full is your calendar?","What kind of schedule are we working around?","Lots already planned, or a bit of room?"],gentle:["Shall we keep the plan gentle?","Want to keep the options small?","Easy mode today, or the usual plan?"]},
    kirishima: {time:["How much time do you have for yourself?","What can actually fit today?","Got some room in the day?"],obligations:["How much is already on your plate?","Is today pretty booked up?","What are you already committed to?"],gentle:["Want a lighter plan today?","Should we keep things simple?","A gentle day or a regular one?"]},
    bakugo: {time:["How much time's actually free?","What's the actual time budget?","How much room have you got?"],obligations:["How packed is your schedule?","What's already fixed?","Calendar full or not?"],gentle:["Keeping the plan light?","Small plan, or normal?","Want the easy version today?"]}
  };
  const PLANNING_REACTIONS = {
    luca: {limited:["A small window is enough.","I'll leave room for what is already planned.","No extra obligation needs to fill that."],room:["There is some room to choose.","Free time can stay free.","I can pick something without filling the whole day."],gentle:["Small options it is.","I'll keep it simple.","A gentle plan is a valid plan."],regular:["Regular options, no quota.","I'll keep the choices flexible.","Nothing needs to be forced."]},
    mina: {limited:["Got it. No cramming another day into this one.","Tiny windows count too.","Let's leave the rest of the calendar alone."],room:["A little breathing room! Nice.","That leaves space for something you actually want.","Fun is allowed to be the plan."],gentle:["Small and cozy it is.","Easy options, no extra homework.","Then let's leave some space."],regular:["Normal-sized options it is.","Cool. A choice, not a checklist.","Let's keep it flexible."]},
    kirishima: {limited:["Got it. Let's not add another shift.","One little option could be enough.","We can keep that bounded."],room:["Nice, you've got a choice.","That leaves room for something you enjoy.","No need to fill every spare minute."],gentle:["Sure. Small and manageable.","Let's keep the options easy.","A lighter plan sounds good."],regular:["Alright. Just options, then.","Sounds good. Keep what fits.","Regular plan, no pressure."]},
    bakugo: {limited:["Then don't cram more into it.","Keep the options short.","Already booked. Don't invent more."],room:["Some room. Doesn't mean fill all of it.","Pick something you actually want.","Fine. Leave a bit of space."],gentle:["Light plan. Done.","Keep it small, then.","Simple options. No extra nonsense."],regular:["Regular plan. Not a bloody quota.","Fine. Pick what fits.","Options, not orders."]}
  };
  // Three authored variants per question; existing response-specific lines remain the first variant.
  const EXTRA_QUESTIONS = {
    mina: {
      mood:["What kind of mood are we bringing into today?","If today had an emotional weather forecast, what would it be?"],
      sleep:["Did your pillow do its job last night?","How rested did you feel when you woke up?"],
      energy:["What are we working with, battery-wise?","Do you have energy for fun stuff, or are we keeping it tiny?"],
      physicalImpact:["Before we plan anything, how's your body feeling?","Is anything physically making the day less easy?"],
      symptoms:["Which symptoms are bothering you?","Let's name what's going on, even the little things."],
      illness:["Are you feeling ill, or is it more aches and discomfort?","Is this a sick day kind of feeling?"],
      sickLeave:["Did you take the day off work?","Were you able to call out today?"],
      sickLeaveWhy:["What kept you from taking the day off?","What was behind going to work?"],
      stress:["How crowded is your head right now?","Is stress taking up much space today?"]
    },
    kirishima: {
      mood:["How are you holding up, honestly?","Where's your head at today?"],
      sleep:["Did you get enough rest last night?","How was your night — did you manage to recharge?"],
      energy:["How much energy have you got to work with?","Feeling up for things, or running pretty low?"],
      physicalImpact:["Is your body making anything harder today?","Any aches or discomfort you want us to account for?"],
      symptoms:["What's bothering you physically?","Which things are you feeling right now?"],
      illness:["Is it more discomfort, or do you feel ill?","Would you say you're sick today?"],
      sickLeave:["Were you able to take time off work?","Did you stay home from work today?"],
      sickLeaveWhy:["What made you feel you needed to go in?","What influenced that decision?"],
      stress:["How much are you carrying mentally?","Does the day feel manageable, stress-wise?"]
    },
    bakugo: {
      mood:["How're you doing? Actual answer.","What's your mood like right now?"],
      sleep:["Did you sleep properly?","How much did last night actually help?"],
      energy:["Battery level. Be realistic.","How much energy's left in the tank?"],
      physicalImpact:["Anything hurting or slowing you down?","How much is your body getting in the way?"],
      symptoms:["Which symptoms? All that apply.","Name what's bothering you. No guessing."],
      illness:["Discomfort or actual illness?","Feeling sick, or just sore?"],
      sickLeave:["Take the day off work?","Did you stay home?"],
      sickLeaveWhy:["What kept you going in?","Why'd you decide against calling out?"],
      stress:["How much pressure are you under?","How overloaded is your head today?"]
    }
  };
  const INTENT_QUESTIONS = {
    style:["What kind of day would feel good?","How would you like today to feel?","What sort of day are you in the mood for?"],
    interests:["What sounds appealing today? Pick anything you want.","Which things would you actually like to make time for?","What are you interested in, if anything?"],
    details:["Anything more specific? Only answer what helps.","Want to narrow that down a little?","Any details that would make the suggestions fit better?"]
  };
  const INTERESTS = ["home","learning","reading","gaming","creative","watching","bodyCare","beauty","work"];
  const INTENT_LABELS = {home:"home",learning:"learning",reading:"reading",gaming:"gaming",creative:"creative time",watching:"watching",bodyCare:"body care",beauty:"beauty",work:"productive work"};
  let briefingDate = null;
  let initialized = false;
  let provisionalCompanion = null;
  let conversationStep = 0;
  let conversationEditing = false;
  let reflectionRequested = false;
  let activeDialogSpeaker = null;
  let actionTimerTicker = null;
  let swapContext = null;
  let fullRefreshQueued = false;

  init();

  function init() {
    bindEvents();
    const changed = ensureState();
    const rewardUpgraded = ensureTodayCheckInStoryEnergyReward();
    initialized = true;
    const gameContinuityUpgraded = ensureGameContinuityV314dz5();
    if (changed || rewardUpgraded || gameContinuityUpgraded) {
      const source = rewardUpgraded ? "daily-checkin-v272-reward-migration" : gameContinuityUpgraded ? "daily-game-continuity-v314dz5" : "daily-planner-init";
      persist(source, { render: false });
    }
    render();
    actionTimerTicker = window.setInterval(updateLiveActionTimers, 1000);
  }

  function bindEvents() {
    els.start?.addEventListener("click", () => openBriefing(false));
    els.edit?.addEventListener("click", () => openBriefing(true));
    byId("dailyIntentEdit")?.addEventListener("click",()=>openBriefing(true,true));
    els.heroButton?.addEventListener("click", handleHeroAction);
    els.mobileButton?.addEventListener("click", handleHeroAction);
    els.close?.addEventListener("click", closeBriefing);
    els.cancel?.addEventListener("click", closeBriefing);
    els.conversationNext?.addEventListener("click", continueConversation);
    byId("dailyConversationReflect")?.addEventListener("click", () => {
      const steps = activeConversationSteps();
      if (conversationStep !== steps.length - 1 || !stepAnswered(steps[conversationStep])) return;
      reflectionRequested = true;
      els.form.requestSubmit();
    });
    els.conversationBack?.addEventListener("click", () => {showConversationStep(Math.max(0, conversationStep - 1));saveDraft();});
    els.dialog?.addEventListener("cancel", () => saveDraft());
    els.form?.addEventListener("change", handleConversationAnswer);
    els.form?.addEventListener("submit", saveBriefing);
    els.rebalance?.addEventListener("click", rebalanceForHeavierDay);
    els.swapClose?.addEventListener("click", closeSwapDialog);
    els.swapCancel?.addEventListener("click", closeSwapDialog);
    els.swapSnooze?.addEventListener("click", snoozeSwapSuggestion);

    document.addEventListener("click", event => {
      if (event.target.closest?.("[data-daily-reflect]")) { openDailyReflection(); return; }
      if (event.target.closest?.("[data-daily-todoist]")) {window.LifeRPGTodoist?.open?.();return;}
      const holidayAction = event.target.closest?.("[data-daily-holiday]");
      if (holidayAction) {
        const goal = window.LifeRPGHoliday?.goalById?.(holidayAction.dataset.dailyHoliday);
        if (goal?.linkedTodoistId) window.LifeRPGTodoist?.open?.();
        else window.LifeRPGHoliday?.open?.();
        return;
      }
      if (event.target.closest?.("[data-daily-surprise]")) {
        const choices = swapContext?.candidates || [];
        if (choices.length) {
          const index = Math.floor(Math.abs(seededJitter(`${todayKey()}|${swapContext.current.sourceId}|${swapContext.current.rerolls || 0}`)) * 10000) % choices.length;
          applySwapCandidate(choices[index], { reason: "surprise" });
        }
        return;
      }
      if (event.target.closest?.("[data-daily-dismiss]")) { dismissSwapSuggestion(); return; }
      if (event.target.closest?.("[data-daily-wish]")) { app.showView?.("shop"); return; }
      const newBatch = event.target.closest?.("[data-daily-new-batch]");
      if (newBatch) {
        startNewBatch();
        return;
      }

      const swap = event.target.closest?.("[data-daily-swap]");
      if (swap) {
        openSwapDialog(swap.dataset.dailySwap);
        return;
      }

      const swapOption = event.target.closest?.("[data-daily-swap-option]");
      if (swapOption) {
        chooseSwapOption(Number(swapOption.dataset.dailySwapOption || 0));
        return;
      }

      const timerStart = event.target.closest?.("[data-daily-timer-start]");
      if (timerStart) {
        const quest = findQuest(timerStart.dataset.dailyTimerStart);
        if (!quest) return;
        const minutes = Math.max(1, Number(timerStart.dataset.dailyTimerMinutes || estimatedMinutes(quest) || questTargetValue(quest) || 15));
        const context = dailyTimerContext(quest);
        if (quest.systemRole === "focus-work") {
          window.LifeRPGTime?.startFocus?.({
            linkedQuestId: quest.id,
            label: quest.name,
            minutes,
            breakMinutes: minutes >= 45 ? 10 : 5,
            categoryId: "work_home",
            subcategory: "Preparation"
          });
        } else {
          window.LifeRPGTime?.startAction?.({
            linkedQuestId: quest.id,
            label: quest.name,
            minutes,
            categoryId: context.categoryId,
            subcategory: context.subcategory
          });
        }
        updateLiveActionTimers();
        return;
      }

      const timerFinish = event.target.closest?.("[data-daily-timer-finish]");
      if (timerFinish) {
        window.LifeRPGTime?.finishActive?.();
        return;
      }

      const timerCancel = event.target.closest?.("[data-daily-timer-cancel]");
      if (timerCancel) {
        const active=window.LifeRPGTime?.getActive?.();
        const pick=todayRecord()?.picks?.find(p=>(p.sourceType||"quest")==="quest"&&p.sourceId===timerCancel.dataset.dailyTimerCancel);
        window.LifeRPGTime?.cancelActive?.();
        // A confirmed cancellation offers optional feedback; canceling the modal
        // leaves the original suggestion in place and never deducts anything.
        if(active && !window.LifeRPGTime?.getActive?.() && pick) openSwapDialog(pick.slot);
        return;
      }

      const garden=event.target.closest?.("[data-daily-curiosity-garden]");
      if(garden) return window.LifeRPGSmartQuests?.openCuriosityInGarden?.(garden.dataset.dailyCuriosityGarden);
      const concrete = event.target.closest?.("[data-daily-concrete]");
      if (concrete) {
        const day=todayRecord(), pick=day?.picks?.find(p=>p.slot===concrete.dataset.dailyConcrete), quest=findQuest(pick?.sourceId);
        if (!quest || !pick?.questContext || !concreteQuestContext(quest,day.checkIn,pick.questContext)) return app.showToast?.("This resource is no longer available. Swap the suggestion.");
        window.LifeRPGSmartQuests?.launchRecommendation?.(quest,pick.questContext);
        return;
      }

      const bookGarden = event.target.closest?.("[data-daily-book-garden]");
      if (bookGarden) return window.LifeRPGKnowledgeWorkshop?.openBookNotes?.(bookGarden.dataset.dailyBookGarden);
      const nativeAction = event.target.closest?.("[data-daily-native]");
      if (nativeAction) {
        window.LifeRPGNativeActions?.launchQuest?.(nativeAction.dataset.dailyNative, { origin: "daily", slot: nativeAction.dataset.dailyNativeSlot || "" });
        return;
      }

      const inspiration = event.target.closest?.("[data-daily-inspiration]");
      if (inspiration) {
        window.LifeRPGInspirations?.openForQuest?.(inspiration.dataset.dailyInspiration, inspiration.dataset.dailyInspirationRole || "");
        return;
      }

      const sudoku = event.target.closest?.("[data-daily-sudoku]");
      if (sudoku) {
        window.LifeRPGSudoku?.openForQuest?.(sudoku.dataset.dailySudoku);
        return;
      }

      const log = event.target.closest?.("[data-daily-log]");
      if (log) {
        openQuestLog(log.dataset.dailyLog, Number(log.dataset.dailyUnits || 0));
        return;
      }

      const adventureLog = event.target.closest?.("[data-daily-adventure-log]");
      if (adventureLog) {
        window.LifeRPGAdventures?.openLog?.(adventureLog.dataset.dailyAdventureLog, adventureLog.dataset.dailyAdventureAction || null);
        return;
      }

      const adventureWorkspace = event.target.closest?.("[data-daily-adventure-workspace]");
      if (adventureWorkspace) {
        window.LifeRPGAdventureWorkspace?.openWorkspace?.(adventureWorkspace.dataset.dailyAdventureWorkspace);
        return;
      }

      const seriesDone=event.target.closest?.("[data-daily-series-done]");
      if(seriesDone){
        const pick=todayRecord()?.picks?.find(p=>p.slot===seriesDone.dataset.dailySeriesDone && p.sourceType==="series" && ["comfort","background"].includes(p.seriesMode));
        if(pick&&!pick.untrackedDoneAt){pick.untrackedDoneAt=Date.now();persist("daily-untracked-viewing");}
        return;
      }
      const series = event.target.closest?.("[data-daily-series]");
      if (series) {
        const api=window.LifeRPGSeries, item=api?.find(series.dataset.dailySeries);
        const pick=todayRecord()?.picks?.find(p=>p.sourceType==="series"&&p.sourceId===item?.id);
        if(pick?.seriesMode==="rewatch-start"){
          if(!window.confirm("Start a separate tracked rewatch? Existing history stays intact."))return;
          const result=api.startRewatch(item.id);
          if(!result?.ok)return;
          pick.seriesMode="episode";pick.seriesCycleId=result.cycle.id;pick.seriesEpisodeId=api.nextEpisode(item)?.id;persist("daily-series-rewatch");
        }
        api?.open?.(series.dataset.dailySeries,pick?.seriesEpisodeId||series.dataset.dailySeriesEpisode,{startWatching:!["comfort","background"].includes(pick?.seriesMode)});return;
      }
      const bookLog = event.target.closest?.("[data-daily-book-log]");
      if (bookLog) {
        window.LifeRPGLibrary?.openLog?.(bookLog.dataset.dailyBookLog, {
          type: bookLog.dataset.dailyBookGoalType || "pages",
          amount: Number(bookLog.dataset.dailyBookGoalAmount || 0)
        });
        return;
      }

      const externalKotoba = event.target.closest?.("[data-daily-kotoba-external]");
      if (externalKotoba) {
        openKotobaExternal();
        return;
      }

      const kotoba = event.target.closest?.("[data-daily-kotoba]");
      if (kotoba) {
        startKotobaDaily(kotoba.dataset.dailyKotoba).catch(error => {
          app.showToast?.(`Quick Study: ${String(error?.message || error)} · Öffne ggf. Kotoba Quest.`);
        });
        return;
      }

      const japaneseOpen = event.target.closest?.("[data-daily-japanese-open]");
      if (japaneseOpen) {
        window.LifeRPGJapanesePractice?.start?.(japaneseOpen.dataset.dailyJapaneseOpen, japaneseOpen.dataset.dailyJapaneseMode || "listening");
        return;
      }

      const japaneseLog = event.target.closest?.("[data-daily-japanese-log]");
      if (japaneseLog) {
        window.LifeRPGJapanesePractice?.logSession?.(japaneseLog.dataset.dailyJapaneseLog, japaneseLog.dataset.dailyJapaneseMode || "listening", Number(japaneseLog.dataset.dailyJapaneseMinutes || 15), { source: "daily" });
        return;
      }

      const gameLog = event.target.closest?.("[data-daily-game-log]");
      if (gameLog) {
        window.LifeRPGGames?.openLog?.(
          gameLog.dataset.dailyGameLog,
          0,
          {
            preserveBacklog: gameLog.dataset.dailyGameTrial === "true",
            suggestedAmount: Number(gameLog.dataset.dailyGameAmount || 0)
          }
        );
      }
    });

    window.addEventListener("life-rpg:render", () => {
      if (!initialized) return;
      ensureState();
      render();
    });

    window.addEventListener("life-rpg:adventure-change", () => {
      if (!initialized) return;
      render();
    });

    window.addEventListener("life-rpg:library-change", () => {
      if (!initialized) return;
      render();
    });

    window.addEventListener("life-rpg:series-change", render);
    window.addEventListener("life-rpg:shop-changed", render);
    // Shop initializes later than Daily in index.html.
    document.addEventListener("DOMContentLoaded",()=>{if(initialized)render();},{once:true});
    window.addEventListener("life-rpg:game-change", event => {
      if (!initialized) return;
      const source = String(event?.detail?.source || "");
      if (["game-motivation", "game-save"].includes(source) && promoteTopVeryHighActiveGame({ persistChange: true })) return;
      render();
    });

    window.addEventListener("life-rpg:japanese-practice-change", () => {
      if (!initialized) return;
      render();
    });

    window.addEventListener("life-rpg:kotoba-quick-change", () => {
      if (!initialized) return;
      render();
    });

    window.addEventListener("life-rpg:time-change", () => {
      if (!initialized) return;
      render();
    });
  }

  function byId(id) {
    return document.getElementById(id);
  }

  function ensureState() {
    const state = app.getState();
    let changed = false;

    if (!state.dailyPlanner || typeof state.dailyPlanner !== "object" || Array.isArray(state.dailyPlanner)) {
      state.dailyPlanner = readShadow() || defaultState();
      changed = true;
    }

    const planner = state.dailyPlanner;
    if (Number(planner.schemaVersion || 0) < SCHEMA) {
      planner.schemaVersion = SCHEMA;
      changed = true;
    }
    if (!planner.days || typeof planner.days !== "object" || Array.isArray(planner.days)) {
      planner.days = {};
      changed = true;
    }
    if (!Array.isArray(planner.companionHistory)) {
      planner.companionHistory = [];
      changed = true;
    }
    if (!planner.rerollMemory || typeof planner.rerollMemory !== "object" || Array.isArray(planner.rerollMemory)) {
      planner.rerollMemory = {};
      changed = true;
    }

    if (!planner.questPreferences || typeof planner.questPreferences!=="object" || Array.isArray(planner.questPreferences)) planner.questPreferences={};
    if (!planner.migrations || typeof planner.migrations !== "object") {
      planner.migrations = {};
      changed = true;
    }

    // The visible manual loadout is retired in V0.14. Keep the quest library itself untouched.
    if (!planner.migrations.retiredLegacyLoadout) {
      if (Array.isArray(state.selectedQuestIds)) {
        const onlyLegacy = state.selectedQuestIds.length > 0 && state.selectedQuestIds.every(id => LEGACY_LOADOUT_IDS.has(id));
        if (onlyLegacy) state.selectedQuestIds = [];
      }
      planner.migrations.retiredLegacyLoadout = true;
      changed = true;
    }

    // V0.18 remembers “Not today” across days, but only as a soft, decaying preference.
    if (!planner.migrations.plannerBrainV2) {
      Object.entries(planner.days || {}).forEach(([date, day]) => {
        Object.values(day?.rerollHistory || {}).flat().forEach(key => {
          if (!key) return;
          const memory = planner.rerollMemory[key] || { count: 0, lastDate: date, lastAt: 0, slots: {} };
          memory.count = Math.min(6, Number(memory.count || 0) + 1);
          if (!memory.lastDate || date > memory.lastDate) memory.lastDate = date;
          planner.rerollMemory[key] = memory;
        });
      });
      planner.migrations.plannerBrainV2 = true;
      changed = true;
    }

    if (!planner.migrations.dailyLifeV23) {
      Object.values(planner.days || {}).forEach(day => {
        if (!day || typeof day !== "object") return;
        ensureDayBatchState(day);
      });
      planner.migrations.dailyLifeV23 = true;
      changed = true;
    }

    if (!planner.migrations.adaptiveQuestFitV283) {
      // Do not silently swap an already-generated daily set on update. The stronger
      // effort/time matching applies to the next check-in, edit or manual reroll.
      planner.migrations.adaptiveQuestFitV283 = true;
      changed = true;
    }

    if (!planner.migrations.stableBuiltInQuestIdsV0284) {
      const migrateQuestId = id => app.migrateQuestId?.(id) || id;
      const migrateSourceKey = key => {
        if (typeof key !== "string" || !key.startsWith("quest:")) return key;
        return `quest:${migrateQuestId(key.slice("quest:".length)) || ""}`;
      };
      const migratePick = pick => (
        pick?.sourceType === "quest" && pick.sourceId
          ? { ...pick, sourceId: migrateQuestId(pick.sourceId) }
          : pick
      );

      Object.values(planner.days || {}).forEach(day => {
        if (!day || typeof day !== "object") return;
        if (Array.isArray(day.picks)) day.picks = day.picks.map(migratePick);
        if (Array.isArray(day.batchHistory)) {
          day.batchHistory = day.batchHistory.map(batch => ({
            ...batch,
            picks: Array.isArray(batch?.picks) ? batch.picks.map(migratePick) : batch?.picks
          }));
        }
        if (day.rerollHistory && typeof day.rerollHistory === "object") {
          Object.keys(day.rerollHistory).forEach(slot => {
            if (Array.isArray(day.rerollHistory[slot])) {
              day.rerollHistory[slot] = day.rerollHistory[slot].map(migrateSourceKey);
            }
          });
        }
      });

      if (planner.rerollMemory && typeof planner.rerollMemory === "object") {
        const migrated = {};
        Object.entries(planner.rerollMemory).forEach(([key, value]) => {
          migrated[migrateSourceKey(key)] = value;
        });
        planner.rerollMemory = migrated;
      }

      planner.migrations.stableBuiltInQuestIdsV0284 = true;
      changed = true;
    }

    trimHistory(planner);
    writeShadow(planner);
    return changed;
  }

  function defaultState() {
    return {
      schemaVersion: SCHEMA,
      days: {},
      companionHistory: [],
      rerollMemory: {},
      migrations: {}
    };
  }

  function plannerState() {
    ensureState();
    return app.getState().dailyPlanner;
  }

  function readShadow() {
    try {
      const raw = localStorage.getItem(SHADOW_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw);
      if (!value || typeof value !== "object") return null;
      return value;
    } catch {
      return null;
    }
  }

  function writeShadow(_value) {
    // V0.31.4ag: the canonical Life RPG save is now quota-safe. Older releases
    // duplicated this entire subsystem into localStorage, which could exhaust
    // Safari's small per-origin quota. Keep readShadow() for one-way recovery
    // from an old install, but retire the duplicate after the canonical save exists.
    try { localStorage.removeItem(SHADOW_KEY); } catch { /* best-effort cleanup */ }
  }

  function persist(source, { render: shouldRender = true } = {}) {
    const planner = plannerState();
    trimHistory(planner);
    writeShadow(planner);
    const saved = app.saveState({ source });
    if (shouldRender) render();
    return saved;
  }

  function trimHistory(planner) {
    const keys = Object.keys(planner.days || {}).sort();
    while (keys.length > MAX_DAY_HISTORY) {
      delete planner.days[keys.shift()];
    }
    if (Array.isArray(planner.companionHistory) && planner.companionHistory.length > MAX_COMPANION_HISTORY) {
      planner.companionHistory = planner.companionHistory.slice(-MAX_COMPANION_HISTORY);
    }
    if (planner.rerollMemory && typeof planner.rerollMemory === "object") {
      const entries = Object.entries(planner.rerollMemory);
      if (entries.length > MAX_REROLL_MEMORY) {
        entries
          .sort((a, b) => memorySortValue(b[1]) - memorySortValue(a[1]))
          .slice(MAX_REROLL_MEMORY)
          .forEach(([key]) => delete planner.rerollMemory[key]);
      }
    }
  }

  function memorySortValue(memory) {
    if (Number(memory?.lastAt || 0)) return Number(memory.lastAt);
    const parsed = memory?.lastDate ? new Date(`${memory.lastDate}T12:00:00`).getTime() : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function todayRecord() {
    return plannerState().days[todayKey()] || null;
  }

  function render() {
    const day = todayRecord();
    let bonusAwarded = false;
    if (day?.checkIn) {
      ensureDayBatchState(day);
      bonusAwarded = maybeAwardIndividualPicks(day);
    }
    renderBriefing(day);
    renderPicks(day);
    renderBatchStatus(day);
    renderHeroButton(day);
    renderMobileCheckin(day);
    if (bonusAwarded) queueFullRefresh();
  }

  function queueFullRefresh() {
    if (fullRefreshQueued) return;
    fullRefreshQueued = true;
    requestAnimationFrame(() => {
      fullRefreshQueued = false;
      app.renderAll?.();
    });
  }

  function renderHeroButton(day) {
    if (!els.heroButton) return;
    if (day?.checkIn) {
      const reward = day.checkInReward;
      const streak = Number(reward?.streak || currentCheckInStreak());
      els.heroButton.innerHTML = `<span>✦</span> Review today's picks${streak > 1 ? ` · ${streak} day streak` : ""}`;
      return;
    }
    const projected = projectedCheckInReward();
    els.heroButton.innerHTML = `<span>✦</span> Daily check-in · +${formatEnergy(projected.storyEnergy)} 🔥 · +${projected.xp} XP · +${projected.coins || 0} 🪙`;
  }

  function renderMobileCheckin(day) {
    if (!els.mobileCard || !els.mobileButton) return;
    const moment = currentMoment();
    if (els.mobileKicker) els.mobileKicker.textContent = moment.id === "morning" ? "MORNING CHECK-IN" : "DAILY CHECK-IN";

    if (day?.checkIn) {
      const reward = day.checkInReward || {};
      const streak = Number(reward.streak || currentCheckInStreak());
      const xp = Number(reward.xp || 0);
      const storyEnergy = Number(reward.storyEnergy || 0);
      const coins = Number(reward.coins || 0);
      if (els.mobileTitle) els.mobileTitle.textContent = streak > 1 ? `${streak}-day check-in streak.` : "Today's check-in is done.";
      if (els.mobileMeta) els.mobileMeta.textContent = `${storyEnergy ? `+${formatEnergy(storyEnergy)} 🔥 · ` : ""}${xp ? `+${xp} XP · ` : ""}${coins ? `+${coins} 🪙 · ` : ""}Your check-in is saved for today.`;
      els.mobileButton.textContent = "Review day";
      els.mobileCard.classList.add("is-done-v271");
      return;
    }

    const projected = projectedCheckInReward();
    if (els.mobileTitle) els.mobileTitle.textContent = moment.id === "morning" ? "Do the tiny morning check-in." : "You can still check in today.";
    if (els.mobileMeta) els.mobileMeta.textContent = `+${formatEnergy(projected.storyEnergy)} 🔥 · +${projected.xp} XP · +${projected.coins || 0} 🪙 today · ${projected.streak} day streak if completed`;
    els.mobileButton.textContent = "Check in";
    els.mobileCard.classList.remove("is-done-v271");
  }

  function handleHeroAction() {
    const day = todayRecord();
    if (day?.checkIn) {
      els.panel?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      openBriefing(false);
    }
  }

  function renderBriefing(day) {
    if (!els.state || !els.companion) return;

    if (!day?.checkIn) {
      const draft=plannerState().checkInDraft;
      const candidate=draft?.date===todayKey() && draft.companion?.id ? companionById(draft.companion.id):companionForDate();
      els.companion.innerHTML = companionMarkup(candidate, { preview: true });
      els.state.innerHTML = `
        <div class="daily-not-started-v14">
          <span class="daily-not-started-icon-v14">✦</span>
          <div>
            <strong>A short conversation. Then the choices get smaller.</strong>
            <p>Answer one thing at a time. Showing up earns a little Story Energy and XP; the rest of Life RPG can use the answers quietly in the background.</p>
          </div>
        </div>`;
      els.start?.classList.remove("hidden");
      if (els.start) {
        const projected = projectedCheckInReward();
        els.start.textContent = `Start check-in · +${formatEnergy(projected.storyEnergy)} 🔥 · +${projected.xp} XP · +${projected.coins || 0} 🪙`;
      }
      els.edit?.classList.add("hidden");
      return;
    }

    els.companion.innerHTML = companionMarkup(companionForSavedDay(day), { day });
    els.state.innerHTML = briefingSummaryMarkup(day.checkIn);
    els.start?.classList.add("hidden");
    els.edit?.classList.remove("hidden");
  }

  function briefingSummaryMarkup(checkIn) {
    const capacity = capacityLabel(checkIn);
    const health = normalizedHealth(checkIn);
    const scheduleChips = health.dayCleared
      ? `<div class="daily-summary-chip-v14"><span>🩹</span><div><small>SICK DAY</small><strong>Work + fixed commitments cleared</strong></div></div>`
      : `<div class="daily-summary-chip-v14"><span>◷</span><div><small>FREE TIME</small><strong>${esc(LABELS.time[checkIn.time] || checkIn.time)}</strong></div></div>
         <div class="daily-summary-chip-v14"><span>☷</span><div><small>FIXED LOAD</small><strong>${esc(LABELS.obligations[checkIn.obligations] || checkIn.obligations)}</strong></div></div>`;
    return `
      <div class="daily-summary-v14">
        <div class="daily-summary-chip-v14"><span>🌸</span><div><small>MOOD</small><strong>${esc(LABELS.mood[checkIn.mood] || "—")}</strong></div></div>
        <div class="daily-summary-chip-v14"><span>☾</span><div><small>SLEEP</small><strong>${esc(LABELS.sleep[checkIn.sleep] || checkIn.sleep || "—")}</strong></div></div>
        <div class="daily-summary-chip-v14"><span>⚡</span><div><small>ENERGY</small><strong>${esc(LABELS.energy[checkIn.energy] || checkIn.energy || "—")}</strong></div></div>
        <div class="daily-summary-chip-v14"><span>◇</span><div><small>STRESS</small><strong>${esc(LABELS.stress[checkIn.stress] || "—")}</strong></div></div>
        ${scheduleChips}
      </div>
      ${healthSummaryMarkup(checkIn)}
      ${checkIn.loadNote ? `<div class="daily-plan-context-v303"><span>🗓</span><div><small>KNOWN TODAY</small><strong>${esc(checkIn.loadNote)}</strong></div></div>` : ""}
      ${actualTimeLoadMarkup()}
      ${checkInRewardMarkup(todayRecord()?.checkInReward)}
      <div class="daily-capacity-note-v14 ${checkIn.gentle ? "gentle" : ""}">
        <span>${checkIn.gentle ? "♡" : "✿"}</span>
        <div><small>PLANNER READ</small><strong>${esc(capacity.title)}</strong><p>${esc(capacity.text)}</p></div>
      </div>
      ${momentNoteMarkup(checkIn)}
      <button class="secondary-button" type="button" data-daily-reflect>✎ Open today’s journal · optional reflection</button>`;
  }

  function healthSummaryMarkup(checkIn) {
    const health = normalizedHealth(checkIn);
    if (health.impact === "none") return "";
    const symptomLabels = health.symptoms.map(key => HEALTH_LABELS.symptoms[key]).filter(Boolean);
    if (health.other) symptomLabels.push(health.other);
    const illness = HEALTH_LABELS.illness[health.illness] || "";
    const leave = health.sickLeave ? HEALTH_LABELS.sickLeave[health.sickLeave] : "";
    const why = health.sickLeaveWhy ? HEALTH_LABELS.sickLeaveWhy[health.sickLeaveWhy] : "";
    return `<div class="daily-plan-context-v303 daily-health-context-v314a"><span>🩹</span><div><small>BODY / RECOVERY CONTEXT</small><strong>${esc(HEALTH_LABELS.impact[health.impact] || health.impact)}${illness ? ` · ${esc(illness)}` : ""}</strong><p>${esc(symptomLabels.join(" · ") || "Physical symptoms logged")}${leave ? `<br>${esc(leave)}${why ? ` · ${esc(why)}` : ""}${health.sickLeaveNote ? ` · ${esc(health.sickLeaveNote)}` : ""}` : ""}${health.dayCleared ? `<br>Work + fixed commitments cleared for the sick day.` : ""}</p></div></div>`;
  }

  function actualTimeLoadMarkup() {
    const summary = window.LifeRPGTime?.getTodaySummary?.();
    const workMinutes = Math.max(0, Number(summary?.workMinutes || 0));
    if (workMinutes < 30) return "";
    const focusMinutes = Math.max(0, Number(summary?.focusMinutes || 0));
    const copy = workMinutes >= 420
      ? "That is already a full, heavy workday. The planner should not treat the evening like unused capacity."
      : workMinutes >= 300
        ? "A substantial part of today's capacity is already accounted for. Rebalance if the morning estimate was too optimistic."
        : "Real work is now part of today's load instead of invisible background effort.";
    return `<div class="daily-plan-context-v303 actual-load-v304"><span>◷</span><div><small>ACTUAL LOAD SO FAR</small><strong>${esc(formatDuration(workMinutes))} work${focusMinutes ? ` · ${esc(formatDuration(focusMinutes))} focused` : ""}</strong><p>${esc(copy)}</p></div></div>`;
  }

  function capacityLabel(checkIn) {
    const sleep = VALUE.sleep[checkIn.sleep] ?? 1;
    const energy = VALUE.energy[checkIn.energy] ?? 1;
    const time = VALUE.time[checkIn.time] ?? 1;
    const obligations = VALUE.obligations[checkIn.obligations] ?? 1;
    const stressPenalty = ({ calm: 0, light: 0.08, medium: 0.28, high: 0.62, overload: 1.0 })[checkIn.stress] || 0;
    const moodPenalty = ({ rough: 0.28, meh: 0.12 })[checkIn.mood] || 0;
    const recoveryNeed = healthRecoveryNeed(checkIn);
    const score = sleep * 0.2 + energy * 0.4 + time * 0.2 + obligations * 0.2 - stressPenalty - moodPenalty - (checkIn.gentle ? 1.1 : 0) - recoveryNeed * 0.42;

    if (recoveryNeed >= 2.5) {
      return { title: "This is a recovery-first day.", text: "Physical symptoms / illness count as real load. Rest keeps its full useful duration; demanding actions shrink or disappear instead." };
    }
    if (checkIn.gentle || score < 0.8) {
      return { title: "Keep the floor low today.", text: "Care and recovery get priority. If the fixed load is already heavy, Life RPG may skip the Anchor entirely." };
    }
    if (score < 1.55) {
      return { title: "A lighter day fits best.", text: "The plan stays small: one realistic Anchor at most, something restorative, and an Optional only if it earns its place." };
    }
    if (score < 2.35) {
      return { title: "You have some usable room.", text: "A meaningful Anchor can fit, but Care still belongs in the plan and Optional stays genuinely optional." };
    }
    return { title: "There is room for a bigger move.", text: "The Anchor can be more ambitious without turning the whole day into productivity mode; hobbies and recovery still count." };
  }

  function renderPicks(day) {
    if (!els.picks || !els.picksEmpty || !els.picksCount) return;
    els.rebalance?.classList.toggle("hidden", !day?.checkIn);
    byId("dailyIntentEdit")?.classList.toggle("hidden",!day?.checkIn);
    if (day?.checkIn && els.rebalance) {
      const workMinutes = Math.max(0, Number(window.LifeRPGTime?.getTodaySummary?.()?.workMinutes || 0));
      els.rebalance.textContent = workMinutes >= 300 ? `${formatDuration(workMinutes)} work logged · lighten plan ↻` : "Day got heavier ↻";
    }
    if (!day?.checkIn) {
      els.picks.innerHTML = "";
      els.picksEmpty.classList.remove("hidden");
      els.picksCount.textContent = "Waiting for briefing";
      return;
    }

    const picks = Array.isArray(day.picks) ? day.picks : [];
    if (!picks.length) {
      const heavy = ["help", "busy"].includes(day.checkIn.obligations) || ["none", "little"].includes(day.checkIn.time);
      els.picks.innerHTML = `
        <div class="daily-no-candidates-v14">
          <span>${heavy ? "♡" : "☷"}</span><div><strong>${heavy ? "Your existing day is already the main load." : "Nothing genuinely useful fits right now."}</strong><p>${heavy ? "Life RPG is deliberately not inventing extra work. Come back later, edit the check-in, or choose something from your libraries if you actually want it." : "Add a concrete Side Adventure next action, mark a book Reading, keep a game in rotation, or use one of the small bounded actions on the Quest Board."}</p></div>
        </div>`;
      els.picksEmpty.classList.add("hidden");
      els.picksCount.textContent = "No extra action needed";
      return;
    }

    els.picksEmpty.classList.add("hidden");
    const completed = picks.filter(pick => pickCompletion(pick).done).length;
    const batch = Math.max(1, Number(day.batchIndex || 1));
    els.picksCount.textContent = picks.length === 3 ? `Set ${batch} · ${completed}/${picks.length} complete` : `${picks.length} smart action${picks.length === 1 ? "" : "s"} · ${completed} done`;
    els.picks.innerHTML = picks.map(pick=>{
      const key=`${todayKey()}:${pick.bonusIdentity||bonusIdentity(pick)}`;
      const receipt=day.individualBonuses?.[key];
      const eligible=pick.individualBonus&&!legacyBonusPaid(day)&&(day.economyPlanVersion||Object.keys(day.individualBonuses||{}).length<MAX_PICK_BONUSES);
      const label=receipt?`✓ +${receipt.coins} bonus Coins`:eligible&&!pickCompletion(pick).done?`+${day.economyPlanVersion?PICK_BONUS_COINS:3} bonus Coins on completion`:"";
      return pickCardMarkup(pick).replace(/<\/article>\s*$/,label?`<small class="daily-pick-bonus-p3a">${esc(label)}</small></article>`:"</article>");
    }).join("");
  }

  function pickCardMarkup(pick) {
    const slot = SLOTS[pick.slot] || SLOTS.focus;

    if (pick.sourceType === "todoist") {
      const task=window.LifeRPGTodoist?.getTask?.(pick.sourceId);
      const completion=pickCompletion(pick),done=completion.done;
      if(!task && !done)return unavailablePickMarkup(pick,slot,"Todoist is not connected or the task has changed. Connect or swap this suggestion.");
      return `<article class="daily-pick-v14 ${slot.className} ${done?'done':''}">
        <div class="daily-pick-top-v14"><span class="daily-pick-icon-v14">☑</span><div><small>${slot.kicker} · TODOIST</small><strong>${slot.title}</strong></div>${done?'<span class="daily-pick-done-v14">✓ Done</span>':''}</div>
        <div class="daily-pick-quest-v14"><h3>${esc(task?.content||'Todoist-Aufgabe abgeschlossen')}</h3><p class="daily-pick-reason-v14">${esc(pick.reason||'A task already on your list.')}</p></div>
        <div class="daily-pick-actions-v14"><button class="primary-button" data-daily-todoist type="button">${done?'Todoist öffnen':'Aufgabe in Todoist öffnen & erledigen'}</button><button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button></div></article>`;
    }
    if (pick.sourceType === "holiday") {
      const goal = window.LifeRPGHoliday?.goalById?.(pick.sourceId);
      if (!goal) return unavailablePickMarkup(pick, slot, "This holiday goal has been removed. Swap it for something else.");
      const done = Boolean(goal.doneAt);
      return `<article class="daily-pick-v14 daily-holiday-card-v314dz23 ${slot.className} ${done ? "done" : ""}">
        <div class="daily-pick-top-v14"><span class="daily-pick-icon-v14">🌸</span><div><small>${slot.kicker} · LIFE CHAPTER</small><strong>${slot.title}</strong></div>${done ? '<span class="daily-pick-done-v14">✓ Done</span>' : ''}</div>
        <div class="daily-pick-quest-v14"><div class="daily-adventure-meta-v15"><span class="daily-realm-pill-v14">${goal.group === 'school' ? '📚 Work' : goal.group === 'space' || goal.group === 'digital' ? '🏡 Home' : '🌸 Joy'}</span><span class="daily-adventure-source-v15">~${Number(goal.minutes || 15)} min</span></div>
        <h3>${esc(goal.title)}</h3><div class="daily-goal-v14"><span>✦</span><div><small>NEXT POSSIBLE STEP</small><strong>${esc(goal.title)}</strong></div></div><p class="daily-pick-reason-v14">${esc(pick.reason || 'One concrete step toward a genuinely free break.')}</p></div>
        <div class="daily-pick-actions-v14"><button type="button" class="primary-button" data-daily-holiday="${escAttr(goal.id)}">Open Life Chapter</button><button type="button" class="secondary-button" data-daily-swap="${escAttr(pick.slot)}">↻ Swap</button></div>
      </article>`;
    }

    if (pick.sourceType === "kotoba") {
      const completion = pickCompletion(pick);
      const done = completion.done;
      const reviews = pick.kotobaKind === "reviews";
      return `
        <article class="daily-pick-v14 ${slot.className} daily-kotoba-pick-v314dz4 ${done ? "done" : ""}">
          <div class="daily-pick-top-v14"><span class="daily-pick-icon-v14">${slot.icon}</span><div><small>${slot.kicker}</small><strong>${slot.title}</strong></div>${done ? '<span class="daily-pick-done-v14">✓ Finish line</span>' : ""}</div>
          <div class="daily-pick-quest-v14">
            <div class="daily-adventure-meta-v15"><span class="daily-realm-pill-v14">あ Japanese</span><span class="daily-action-ready-v314dz4">✓ ACTION READY</span><span class="daily-adventure-source-v15">🌸 Kotoba Quest</span><span class="daily-adventure-source-v15">~${formatNumber(pick.minutes || 15)} min</span></div>
            <h3>${esc(pick.title || (reviews ? "Kotoba Quick Study" : "Kotoba Dungeon · 1 run"))}</h3>
            <div class="daily-goal-v14"><span>✦</span><div><small>WHAT COUNTS AS DONE</small><strong>${reviews ? `${formatNumber(pick.amount || 5)} real due Kotoba reviews` : "Complete 1 Dungeon run"}</strong></div></div>
            ${reviews ? `<p class="daily-kotoba-progress-v314dz37" aria-live="polite">🌸 ${esc(completion.progressText)}</p>` : ""}
            <p class="daily-pick-reason-v14"><b>Why this today?</b> ${esc(pick.reason || "This is ready to start directly.")}</p>
          </div>
          <div class="daily-pick-actions-v14"><button class="primary-button" data-daily-kotoba="${reviews ? "reviews" : "dungeon"}" type="button">${done ? (reviews ? "Weitere Reviews" : "Run another Dungeon") : reviews ? "🌸 In Life RPG üben" : "⚔ Open Dungeon"}</button>${reviews ? `<button class="secondary-button" data-daily-kotoba-external type="button">↗ Kotoba Quest</button>` : ""}<button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button></div>
        </article>`;
    }

    if (pick.sourceType === "japanese-media") {
      const item = window.LifeRPGJapanesePractice?.getItem?.(pick.sourceId) || (app.getState().japanesePracticeLibrary?.items || []).find(entry => entry.id === pick.sourceId);
      if (!item) return unavailablePickMarkup(pick, slot, "This Japanese practice item is no longer in your Library. Swap it for another action.");
      const completion = pickCompletion(pick);
      const done = completion.done;
      const mode = pick.japaneseMode || "listening";
      const modeMeta = window.LifeRPGJapanesePractice?.modeMeta?.(mode) || { icon: mode === "mining" ? "⛏" : "耳", label: mode === "mining" ? "Vocabulary Mining" : "Listening" };
      const motivation = window.LifeRPGJapanesePractice?.motivationMeta?.(item.motivation) || { icon: "🙂", label: "Okay" };
      return `
        <article class="daily-pick-v14 ${slot.className} daily-japanese-media-pick-v314dz4 ${done ? "done" : ""}">
          <div class="daily-pick-top-v14"><span class="daily-pick-icon-v14">${slot.icon}</span><div><small>${slot.kicker}</small><strong>${slot.title}</strong></div>${done ? '<span class="daily-pick-done-v14">✓ Finish line</span>' : ""}</div>
          <div class="daily-pick-quest-v14">
            <div class="daily-adventure-meta-v15"><span class="daily-realm-pill-v14">あ Japanese</span><span class="daily-action-ready-v314dz4">✓ ACTION READY</span><span class="daily-adventure-source-v15">${modeMeta.icon} ${esc(modeMeta.label)}</span><span class="daily-motivation-chip-v314dz4">${motivation.icon} ${esc(motivation.label)}</span></div>
            <h3>${esc(item.title)}</h3>${item.nextLabel ? `<p class="daily-game-platform-v17">Next: ${esc(item.nextLabel)}</p>` : ""}
            <div class="daily-goal-v14"><span>✦</span><div><small>WHAT COUNTS AS DONE</small><strong>${formatNumber(pick.japaneseMinutes || 15)} min · ${esc(modeMeta.label)}${item.nextLabel ? ` · ${esc(item.nextLabel)}` : ""}</strong></div></div>
            <p class="daily-pick-reason-v14"><b>Why this today?</b> ${esc(pick.reason || "Your exact material and link are already saved.")}</p>
          </div>
          <div class="daily-pick-actions-v14"><button class="primary-button" data-daily-japanese-open="${escAttr(item.id)}" data-daily-japanese-mode="${escAttr(mode)}" type="button">▶ Open exact material ↗</button><button class="secondary-button" data-daily-japanese-log="${escAttr(item.id)}" data-daily-japanese-mode="${escAttr(mode)}" data-daily-japanese-minutes="${Number(pick.japaneseMinutes || 15)}" type="button">${done ? "Log more" : `✓ Log ${formatNumber(pick.japaneseMinutes || 15)}m`}</button><button class="text-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button></div>
        </article>`;
    }

    if (pick.sourceType === "series") {
      const item = window.LifeRPGSeries?.find?.(pick.sourceId);
      if (!item) return unavailablePickMarkup(pick, slot, "This series is unavailable.");
      if(["comfort","background"].includes(pick.seriesMode)){
        const done=pickCompletion(pick).done;
        if(!done && seriesRecommendation(item,todayRecord()?.checkIn||{})?.mode!==pick.seriesMode)return unavailablePickMarkup(pick,slot,"This viewing preference is no longer available.");
        return `<article class="daily-pick-v14 ${slot.className} ${done?"done":""}"><div class="daily-pick-body-v14"><small>${esc(slot.title)} · Optional</small><h3>${pick.seriesMode==="background"?"Background viewing":"Comfort rewatch"} · ${esc(item.title)}</h3><p>~${Number(pick.seriesMinutes)} min · no episode logging required</p><button class="secondary-button" data-daily-series="${escAttr(item.id)}" type="button">Open series</button> ${done?"✓ Enjoyed":`<button class="primary-button" data-daily-series-done="${escAttr(pick.slot)}" type="button">Done without episode log</button>`}</div><button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button></article>`;
      }
      const episode = item.seasons.flatMap(s => s.episodes).find(e => e.id === pick.seriesEpisodeId);
      if (!episode) return unavailablePickMarkup(pick, slot, "This episode is unavailable.");
      const completion = pickCompletion(pick);
      if (!completion.done && (item.archivedAt || (pick.seriesMode==="rewatch-start" ? seriesRecommendation(item,todayRecord()?.checkIn||{})?.mode!=="rewatch-start" : !["want","watching","paused"].includes(item.status) || window.LifeRPGSeries.nextEpisode(item)?.id !== episode.id || item.activeCycleId !== pick.seriesCycleId))) return unavailablePickMarkup(pick, slot, "This episode is no longer the next available one. Swap this invitation.");
      return `<article class="daily-pick-v14 ${slot.className} ${completion.done ? "done" : ""}"><div class="daily-pick-body-v14"><small>${esc(slot.title)} · Series · Optional</small><h3>Watch ${esc(window.LifeRPGSeries.label(item, episode))} of ${esc(item.title)}</h3><p>${pick.seriesMinutes ? `~${Number(pick.seriesMinutes)} min estimated` : "Duration unknown"} · ${esc(pick.reason)}</p><p>${esc(completion.progressText)}</p><button type="button" class="primary-button" data-daily-series="${escAttr(item.id)}" data-daily-series-episode="${escAttr(episode.id)}">${pick.seriesMode==="rewatch-start"?"Start tracked rewatch":"Open episode"}</button></div><div class="daily-pick-actions-v14"><button class="secondary-button" type="button" data-daily-swap="${escAttr(pick.slot)}">↻ Swap</button></div></article>`;
    }
    if (pick.sourceType === "book") {
      const book = findBook(pick.sourceId);
      if (!book) return unavailablePickMarkup(pick, slot, "This book is no longer in the Library. Reroll this card to replace it.");
      const completion = pickCompletion(pick);
      const done = completion.done;
      if ((!isEligibleBook(book) || intentExclusion("book",book,todayRecord()?.checkIn||{})) && !done) return unavailablePickMarkup(pick, slot, "This book is no longer available for reading. Reroll this card to replace it.");
      const progress = bookProgress(book);
      const role = bookRoleMeta(book.role);
      const goal = pick.bookGoal || bookGoal(book, pick.slot, todayRecord()?.checkIn || {});
      const progressLine = progress === null
        ? (book.currentPage > 0 ? `Page ${formatNumber(book.currentPage)}` : "Reading progress can stay light")
        : `${progress}% complete · page ${formatNumber(book.currentPage)} / ${formatNumber(book.totalPages)}`;
      return `
        <article class="daily-pick-v14 ${slot.className} daily-book-pick-v16 ${done ? "done" : ""}">
          <div class="daily-pick-top-v14">
            <span class="daily-pick-icon-v14">${slot.icon}</span>
            <div><small>${slot.kicker}</small><strong>${slot.title}</strong></div>
            ${done ? '<span class="daily-pick-done-v14">✓ Finish line</span>' : ""}
          </div>
          <div class="daily-pick-quest-v14">
            <div class="daily-adventure-meta-v15 daily-book-meta-v16">
              <span class="daily-realm-pill-v14">${role.icon} ${esc(role.label)}</span>
              <span class="daily-adventure-source-v15">📚 Library</span>
              <span class="daily-adventure-source-v15">${esc(sourceEffortLabel("book", book))} · ~${formatNumber(pickEstimatedMinutes(pick, book))} min</span>
              <span class="daily-adventure-progress-v15">${esc(completion.progressText || progressLine)}</span>
            </div>
            <h3>${esc(book.title || "Untitled book")}</h3>
            ${book.author ? `<p class="daily-book-author-v16">${esc(book.author)}</p>` : ""}
            <div class="daily-goal-v14"><span>✦</span><div><small>WHAT COUNTS AS DONE</small><strong>${esc(goal.label)}</strong></div></div>
            <p class="daily-pick-reason-v14"><b>Why this today?</b> ${esc(pick.reason || reasonForBook(book, pick.slot, todayRecord()?.checkIn || {}))}</p>
          </div>
          <div class="daily-pick-actions-v14">
            <button class="primary-button" data-daily-book-log="${escAttr(book.id)}" data-daily-book-goal-type="${escAttr(goal.type)}" data-daily-book-goal-amount="${Number(goal.amount || 0)}" type="button">${done ? "Log more" : "Log this reading"}</button>
            ${book.role!=="fun" && book.role ? `<button class="secondary-button" data-daily-book-garden="${escAttr(book.id)}" type="button">Knowledge Garden</button>`:""}
            <button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>
          </div>
        </article>`;
    }

    if (pick.sourceType === "game") {
      const game = findGame(pick.sourceId);
      if (!game) return unavailablePickMarkup(pick, slot, "This game is no longer in the Games shelf. Reroll this card to replace it.");
      const completion = pickCompletion(pick);
      const done = completion.done;
      if ((!isEligibleGame(game) || intentExclusion("game",game,todayRecord()?.checkIn||{})) && !done) return unavailablePickMarkup(pick, slot, "This game is no longer available for today. Reroll this card to replace it.");
      const role = gameRoleMeta(game.role);
      const motivation = window.LifeRPGGames?.motivationMeta?.(game.motivation) || { icon: "🙂", label: "Okay" };
      const goal = (pick.gameGoal?.amount ? pick.gameGoal : gameGoal(game, pick.slot, todayRecord()?.checkIn || {}));
      const displayGoalLabel = safeGameGoalLabelForDisplay(game, goal);
      const openGoals = Array.isArray(game.goals) ? game.goals.filter(item => !item.done) : [];
      const tracking = gameTrackingMeta(game);
      const progressLine = game.progressMode === "percent"
        ? `${clamp(Number(game.progress || 0), 0, 100)}% complete`
        : `${Number(game.totalMinutes || 0) > 0 ? `${formatDuration(game.totalMinutes || 0)} real time · ` : ""}${openGoals.length ? `${openGoals.length} goal${openGoals.length === 1 ? "" : "s"} open` : `${tracking.label} tracking`}`;
      return `
        <article class="daily-pick-v14 ${slot.className} daily-game-pick-v17 ${done ? "done" : ""}">
          <div class="daily-pick-top-v14">
            <span class="daily-pick-icon-v14">${slot.icon}</span>
            <div><small>${slot.kicker}</small><strong>${slot.title}</strong></div>
            ${done ? '<span class="daily-pick-done-v14">✓ Finish line</span>' : ""}
          </div>
          <div class="daily-pick-quest-v14">
            <div class="daily-adventure-meta-v15 daily-game-meta-v17">
              <span class="daily-realm-pill-v14">${role.icon} ${esc(role.label)}</span>
              <span class="daily-adventure-source-v15">${game.status === "backlog" ? "✦ Backlog trial" : "🎮 Games"}</span>
              <span class="daily-motivation-chip-v314dz4">${motivation.icon} ${esc(motivation.label)}</span>
              <span class="daily-adventure-source-v15">${esc(sourceEffortLabel("game", game))} · ~${formatNumber(pickEstimatedMinutes(pick, game))} min</span>
              <span class="daily-adventure-progress-v15">${esc(completion.progressText || progressLine)}</span>
            </div>
            <h3>${esc(game.title || "Untitled game")}</h3>
            ${game.platform ? `<p class="daily-game-platform-v17">${esc(game.platform)}</p>` : ""}
            <div class="daily-goal-v14"><span>✦</span><div><small>WHAT COUNTS AS DONE</small><strong>${esc(displayGoalLabel)}</strong></div></div>
            <p class="daily-pick-reason-v14"><b>Why this today?</b> ${esc(pick.reason || reasonForGame(game, pick.slot, todayRecord()?.checkIn || {}))}</p>
          </div>
          <div class="daily-pick-actions-v14">
            <button class="primary-button" data-daily-game-log="${escAttr(game.id)}" data-daily-game-amount="${Number(goal.amount || 1)}" data-daily-game-trial="${game.status === "backlog" ? "true" : "false"}" type="button">${done ? "Log more play" : game.status === "backlog" ? gamePlayButtonLabel(game, Number(goal.amount || 1)).replace(/^▶ /, "▶ Try · ") : gamePlayButtonLabel(game, Number(goal.amount || 1))}</button>
            <button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>
          </div>
        </article>`;
    }

    if (pick.sourceType === "adventure") {
      const adventure = findAdventure(pick.sourceId);
      if (!adventure) return unavailablePickMarkup(pick, slot, "This Side Adventure is no longer active. Reroll this card to replace it.");
      const completion = pickCompletion(pick);
      const done = completion.done;
      const expected = pick.roadmapStepId || pick.nextActionId;
      if (!done && (adventure.status !== "active" || !adventure.nextAction || (expected && adventureActionId(adventure) !== expected) || (!expected && pick.adventureGoal?.label && adventureGoal(adventure,pick.slot,todayRecord()?.checkIn || {}).label !== pick.adventureGoal.label))) return unavailablePickMarkup(pick,slot,"This step has changed. Swap for a current action.");
      const progress = adventure.progressMode === "percent" ? clamp(Number(adventure.progress || 0), 0, 100) : null;
      const finishLine = pick.adventureGoal?.label || adventureGoal(adventure, pick.slot, todayRecord()?.checkIn || {}).label;
      const workspaceContext = window.LifeRPGAdventureWorkspace?.contextForItem?.(adventure) || null;
      return `
        <article class="daily-pick-v14 ${slot.className} daily-adventure-pick-v15 ${done ? "done" : ""}">
          <div class="daily-pick-top-v14">
            <span class="daily-pick-icon-v14">${slot.icon}</span>
            <div><small>${slot.kicker}</small><strong>${slot.title}</strong></div>
            ${done ? '<span class="daily-pick-done-v14">✓ Finish line</span>' : ""}
          </div>
          <div class="daily-pick-quest-v14">
            <div class="daily-adventure-meta-v15">
              <span class="daily-realm-pill-v14">${realmIcon(adventure.realm)} ${esc(adventure.realm || "Hobbies")}</span>
              <span class="daily-adventure-source-v15">✧ Side Adventure</span>
              <span class="daily-adventure-source-v15">${esc(sourceEffortLabel("adventure", adventure))} · ~${formatNumber(pickEstimatedMinutes(pick, adventure))} min</span>
              ${progress === null ? "" : `<span class="daily-adventure-progress-v15">${progress}% complete</span>`}
            </div>
            <h3>${esc(adventure.name || "Untitled adventure")}</h3>
            ${workspaceContext?.summary ? `<div class="daily-project-memory-v310"><span>🗂️</span><div><small>SAVED PROJECT MEMORY</small><strong>${esc(workspaceContext.summary)}</strong></div></div>` : ""}
            <div class="daily-goal-v14"><span>✦</span><div><small>WHAT COUNTS AS DONE</small><strong>${esc(finishLine)}</strong></div></div>
            <p class="daily-pick-reason-v14"><b>Why this today?</b> ${esc(pick.reason || reasonForAdventure(adventure, pick.slot, todayRecord()?.checkIn || {}))}</p>
          </div>
          <div class="daily-pick-actions-v14">
            <button class="primary-button" data-daily-adventure-log="${escAttr(adventure.id)}" data-daily-adventure-action="${escAttr(done ? "" : expected || adventureActionId(adventure) || "")}" type="button">${done ? "Log more" : "Log this step"}</button>
            <button class="secondary-button" data-daily-adventure-workspace="${escAttr(adventure.id)}" type="button">Project memory</button>
            <button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>
          </div>
        </article>`;
    }

    const quest = findQuest(pick.sourceId);
    if (!quest) return unavailablePickMarkup(pick, slot, "This item is no longer in the Quest Board. Reroll this card to replace it.");
    if ((quest.manualStatus === "Archived" || quest.plannerEligible === false || !isQuestRecommendationReady(quest)) && !pickCompletion(pick).done) {
      return unavailablePickMarkup(pick, slot, "This action is no longer action-ready for the Living Daily Plan. Swap it for something you can start immediately.");
    }

    const completion = pickCompletion(pick);
    const progress = Number(completion.progress || 0);
    const goal = Number(pick.suggestedUnits || questTargetValue(quest));
    const done = completion.done;
    const unitLabel = friendlyUnitLabel(quest.unitLabel, goal);
    let smartContext = pick.questContext || window.LifeRPGSmartQuests?.contextForQuest?.(quest) || null;
    if (!done && pick.questContext && !concreteQuestContext(quest,todayRecord()?.checkIn||{},pick.questContext)) return unavailablePickMarkup(pick,slot,"The selected resource is no longer available. Swap this action.");
    if (!done && (app.getState().habits?.items||[]).some(h=>h.active!==false&&h.linkedQuestId===quest.id)) return unavailablePickMarkup(pick,slot,"This action is now a Habit. Swap this suggestion.");
    if (!done && ["pause","never"].includes(questPreference(quest.id))) return unavailablePickMarkup(pick,slot,"You paused or excluded this suggestion. Swap it or change its preference in the Quest Board.");
    const reference=smartContext && ["look","proven-look"].includes(smartContext.kind) ? window.LifeRPGInspirations?.getItems?.().find(i=>i.id===smartContext.id) : null;
    if(reference) Object.assign(smartContext={...smartContext},{image:reference.image,url:reference.url});
    const nativeAction = window.LifeRPGNativeActions?.actionInfoForQuest?.(quest) || null;
    const goalText = smartContext?.goal || goalLabel(quest, goal);
    const progressText = progress > 0 ? `${formatNumber(progress)} / ${formatNumber(goal)} ${unitLabel}` : goalText;

    return `
      <article class="daily-pick-v14 ${slot.className} ${done ? "done" : ""}">
        <div class="daily-pick-top-v14">
          <span class="daily-pick-icon-v14">${slot.icon}</span>
          <div><small>${slot.kicker}</small><strong>${slot.title}</strong></div>
          ${done ? '<span class="daily-pick-done-v14">✓ Done</span>' : ""}
        </div>
        <div class="daily-pick-quest-v14">
          <div class="daily-adventure-meta-v15">
            <span class="daily-realm-pill-v14">${realmIcon(quest.realm)} ${esc(quest.realm || "Quest")}</span>
            ${nativeAction ? `<span class="native-action-badge-v314s">${esc(nativeAction.badge || "IN-APP")}</span>` : ""}
            <span class="daily-adventure-source-v15">${esc(planningEffortLabel(quest))}</span>
            <span class="daily-adventure-progress-v15">~${formatNumber(pickEstimatedMinutes(pick,quest))} min</span>
          </div>
          <h3>${esc(smartContext?.kind==="proven-look"?"Get ready · "+smartContext.label:smartContext?.kind==="digital-review"?smartContext.label:quest.name || "Untitled quest")}</h3>
          ${questPreferenceMarkup(quest.id)}
          ${smartContext?.image ? `<div class="daily-inspiration-preview-v310"><img src="${escAttr(smartContext.image)}" alt="" loading="lazy" decoding="async" /><div><small>TODAY'S REFERENCE</small><strong>${esc(smartContext.label || "Saved inspiration")}</strong>${smartContext.url ? `<span>${esc(smartContext.url.replace(/^https?:\/\/(?:www\.)?/, "").split("/")[0])}</span>` : ""}</div></div>` : (smartContext?.label ? `<p class="daily-smart-context-v307"><b>Right now:</b> ${esc(smartContext.label)}</p>` : "")}
          <div class="daily-goal-v14"><span>✦</span><div><small>WHAT COUNTS AS DONE</small><strong>${esc(done ? progressText : goalText)}</strong></div></div>
          ${smartContext?.steps ? `<details><summary>Routine steps</summary><ol>${smartContext.steps.map(step=>`<li><b>${esc(step.name)} · ${step.seconds}s</b> — ${esc(step.tip)}</li>`).join("")}</ol></details>` : ""}
          ${quest.completionHint && !pick.questContext ? `<p class="daily-pick-definition-v303"><b>Definition:</b> ${esc(quest.completionHint)}</p>` : ""}
          <p class="daily-pick-reason-v14"><b>Why this today?</b> ${esc(pick.reason || reasonFor(quest, pick.slot, todayRecord()?.checkIn || {}))}</p>
        </div>
        <div class="daily-pick-actions-v14 ${isTimedQuest(quest) && !done ? "has-direct-timer-v306a" : ""}">
          ${!done && pick.questContext && ["curiosity","explain","look","proven-look","routine"].includes(pick.questContext.kind)
            ? `<button class="primary-button" data-daily-concrete="${escAttr(pick.slot)}" type="button">${pick.questContext.kind==="routine"?"Start routine timer":pick.questContext.kind==="curiosity"?(progress>=goal?"Save answer":"Start Curiosity Dive"):pick.questContext.kind==="explain"?"Write takeaways":"Open saved look"}</button>${pick.questContext.kind==="curiosity"?`<button class="secondary-button" data-daily-curiosity-garden="${escAttr(pick.questContext.id)}" type="button">Knowledge Garden</button>`:""}<button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>`
            : !done && nativeAction
            ? `<button class="primary-button" data-daily-native="${escAttr(quest.id)}" data-daily-native-slot="${escAttr(pick.slot)}" type="button">${esc(nativeAction.label)}</button><button class="text-button" data-daily-log="${escAttr(quest.id)}" data-daily-units="${goal}" type="button">Log manually</button><button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>`
            : !done && ["new-hairstyle", "makeup-look"].includes(quest.systemRole)
              ? `<button class="primary-button" data-daily-inspiration="${escAttr(quest.id)}" data-daily-inspiration-role="${escAttr(quest.systemRole)}" type="button">Open today's reference</button><button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>`
              : isTimedQuest(quest) && !done
                ? timedQuestActionsMarkup(quest, goal, pick.slot, progress)
                : `<button class="primary-button" data-daily-log="${escAttr(quest.id)}" data-daily-units="${goal}" type="button">${done ? "Log more" : "Log progress"}</button><button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>`}
        </div>
      </article>`;
  }

  function isTimedQuest(quest) {
    const unit = String(quest?.unitLabel || "").toLowerCase();
    return /(min|minute|minutes)/.test(unit) && questTargetValue(quest) > 0;
  }

  function timedQuestActionsMarkup(quest, goal, slotName, currentProgress = 0) {
    const active = window.LifeRPGTime?.getActive?.();
    const sameAction = active?.linkedQuestId === quest.id && (active?.mode === "action" || (quest.systemRole === "focus-work" && active?.mode === "focus"));
    if (sameAction) {
      const elapsedSeconds = Math.max(0, Number(window.LifeRPGTime?.getElapsedSeconds?.() || 0));
      const targetSeconds = Math.max(60, Number(active.targetMinutes || goal || 1) * 60);
      const reached = elapsedSeconds >= targetSeconds;
      const clock = reached ? `+${formatTimerClock(elapsedSeconds - targetSeconds)}` : formatTimerClock(targetSeconds - elapsedSeconds);
      return `
        <div class="daily-action-timer-v306a ${reached ? "minimum-reached" : ""}" data-daily-action-live="${escAttr(quest.id)}">
          <div><small>${reached ? "MINIMUM REACHED" : "MINIMUM REMAINING"}</small><strong data-daily-action-clock>${clock}</strong><span data-daily-action-status>${reached ? "Overtime counts too — stop whenever you want." : `${formatNumber(active.targetMinutes || goal)} minutes completes this Daily Action.`}</span></div>
          <button class="primary-button" data-daily-timer-finish="${escAttr(quest.id)}" type="button">${reached ? "Finish & complete" : "Stop & log time"}</button>
          <button class="text-button" data-daily-timer-cancel="${escAttr(quest.id)}" type="button">Cancel</button>
        </div>`;
    }

    if (active) {
      return `<button class="primary-button" type="button" disabled>◷ Another timer is running</button><button class="secondary-button" data-daily-log="${escAttr(quest.id)}" data-daily-units="${goal}" type="button">Log manually</button><button class="text-button" data-daily-swap="${escAttr(slotName)}" type="button">↻ Swap</button>`;
    }

    const remaining = Math.max(1, Number(goal || 0) - Math.max(0, Number(currentProgress || 0)));
    const startLabel = quest.systemRole === "focus-work" ? `▶ Start Focus ${formatNumber(remaining)}m` : `▶ Start ${formatNumber(remaining)}m`;
    return `<button class="primary-button" data-daily-timer-start="${escAttr(quest.id)}" data-daily-timer-minutes="${Number(remaining)}" type="button">${startLabel}</button><button class="secondary-button" data-daily-log="${escAttr(quest.id)}" data-daily-units="${remaining}" type="button">Log manually</button><button class="text-button" data-daily-swap="${escAttr(slotName)}" type="button">↻ Swap</button>`;
  }

  function dailyTimerContext(quest) {
    const realm = String(quest?.realm || "");
    const name = String(quest?.name || "").toLowerCase();
    if (realm === "Home") return { categoryId: "life_admin", subcategory: "Household" };
    if (realm === "Recovery") return { categoryId: "recovery", subcategory: /stretch|yoga|mobility/.test(name) ? "Other recovery" : "Quiet time" };
    if (realm === "Health" && /walk/.test(name)) return { categoryId: "recovery", subcategory: "Walk" };
    if (realm === "Health" && /fresh-air/.test(name)) return { categoryId: "recovery", subcategory: "Other recovery" };
    if (realm === "Health") return { categoryId: "recovery", subcategory: "Other recovery" };
    if (realm === "Work") return { categoryId: "work_home", subcategory: "Preparation" };
    if (realm === "Japanese" || realm === "Knowledge") return { categoryId: "focus", subcategory: "Study" };
    if (realm === "Hobbies") {
      const lane = String(quest?.hobbyLane || "");
      if (lane === "Craft") return { categoryId: "hobby", subcategory: "Craft" };
      if (lane === "Music") return { categoryId: "hobby", subcategory: "Music" };
      if (["Self-Care", "Puzzle"].includes(lane)) return { categoryId: "hobby", subcategory: "Other hobby" };
      return { categoryId: "hobby", subcategory: "Creative" };
    }
    return { categoryId: "other", subcategory: "Other" };
  }

  function updateLiveActionTimers() {
    if (!initialized || document.visibilityState === "hidden") return;
    const active = window.LifeRPGTime?.getActive?.();
    if (!active || !["action", "focus"].includes(active.mode)) return;
    document.querySelectorAll("[data-daily-action-live]").forEach(panel => {
      if (active.linkedQuestId !== panel.dataset.dailyActionLive || !elementIsVisible(panel)) return;
      const elapsedSeconds = Math.max(0, Number(window.LifeRPGTime?.getElapsedSeconds?.() || 0));
      const targetSeconds = Math.max(60, Number(active.targetMinutes || 1) * 60);
      const reached = elapsedSeconds >= targetSeconds;
      panel.classList.toggle("minimum-reached", reached);
      const clock = panel.querySelector("[data-daily-action-clock]");
      const status = panel.querySelector("[data-daily-action-status]");
      const button = panel.querySelector("[data-daily-timer-finish]");
      const kicker = panel.querySelector("small");
      setLiveText(clock, reached ? `+${formatTimerClock(elapsedSeconds - targetSeconds)}` : formatTimerClock(targetSeconds - elapsedSeconds));
      setLiveText(status, reached ? "Overtime counts too — stop whenever you want." : `${formatNumber(active.targetMinutes)} minutes completes this Daily Action.`);
      setLiveText(button, reached ? "Finish & complete" : "Stop & log time");
      setLiveText(kicker, reached ? "MINIMUM REACHED" : "MINIMUM REMAINING");
    });
  }

  function elementIsVisible(node) {
    return Boolean(node?.isConnected && node.getClientRects?.().length);
  }

  function setLiveText(node, value) {
    if (node && node.textContent !== String(value)) node.textContent = String(value);
  }

  function formatTimerClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds || 0)));
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function unavailablePickMarkup(pick, slot, message) {
    return `
      <article class="daily-pick-v14 ${slot.className} unavailable">
        <div class="daily-pick-top-v14"><span class="daily-pick-icon-v14">${slot.icon}</span><div><small>${slot.kicker}</small><strong>${slot.title}</strong></div></div>
        <p>${esc(message)}</p>
        ${(pick.sourceType||"quest")==="quest"&&findQuest(pick.sourceId)?questPreferenceMarkup(pick.sourceId):""}
        <button class="secondary-button" data-daily-swap="${escAttr(pick.slot)}" type="button">↻ Swap</button>
      </article>`;
  }

  function openBriefing(editing, intentOnly=false) {
    if (!els.dialog || !els.form) return;
    const existing = todayRecord();
    briefingDate = todayKey();
    const draft = plannerState().checkInDraft;
    const resume = draft?.date === briefingDate && Boolean(draft.editing) === Boolean(editing && existing?.checkIn);
    const savedSpeaker = resume ? draft.companion?.id : existing?.companion?.id;
    provisionalCompanion = savedSpeaker ? companionById(savedSpeaker) : companionForDate();
    reflectionRequested = false;
    activeDialogSpeaker = null;
    conversationEditing = Boolean(editing && existing?.checkIn);
    conversationStep = 0;

    els.form.reset();
    delete els.form.dataset.sickDayAutoCleared;
    delete els.form.dataset.sickDayPreviousTime;
    delete els.form.dataset.sickDayPreviousObligations;
    delete els.form.dataset.sickDayPreviousLoadNote;
    if (conversationEditing) fillCheckIn(existing.checkIn);
    else {
      if (els.loadNote) els.loadNote.value = "";
      setRadio("dailyPhysicalImpact", "none");
      setRadio("dailyIllness", "no");
    }
    if (resume) restoreDraft(draft);
    renderDialogCompanion(provisionalCompanion);
    activeDialogSpeaker = provisionalCompanion.id;
    if (els.dialogTitle) els.dialogTitle.textContent = conversationEditing ? "Adjust today's check-in." : dialogTitleFor(provisionalCompanion);
    els.dialog.showModal();
    showConversationStep(intentOnly && conversationEditing ? activeConversationSteps().findIndex(el=>el.dataset.dailyQuestion==="style") : resume ? draft.step : 0);
    saveDraft();
  }

  function fillCheckIn(checkIn) {
    setRadio("dailyMood", checkIn.mood);
    setRadio("dailySleep", checkIn.sleep);
    setRadio("dailyEnergy", checkIn.energy);
    const health = normalizedHealth(checkIn);
    setRadio("dailyPhysicalImpact", health.impact);
    els.form?.querySelectorAll('input[name="dailySymptoms"]').forEach(input => { input.checked = health.symptoms.includes(input.value); });
    const symptomOther = byId("dailySymptomOther");
    if (symptomOther) symptomOther.value = health.other || "";
    setRadio("dailyIllness", health.illness);
    if (health.sickLeave) setRadio("dailySickLeave", health.sickLeave);
    if (health.sickLeaveWhy) setRadio("dailySickLeaveWhy", health.sickLeaveWhy);
    const sickLeaveNote = byId("dailySickLeaveNote");
    if (sickLeaveNote) sickLeaveNote.value = health.sickLeaveNote || "";
    setRadio("dailyStress", checkIn.stress);
    setRadio("dailyTime", checkIn.time);
    setRadio("dailyObligations", checkIn.obligations);
    setRadio("dailyGentleChoice", checkIn.gentle ? "yes" : "no");
    if (els.loadNote) els.loadNote.value = String(checkIn.loadNote || "");
    fillIntent(checkIn.intent);
    if (health.illness === "yes" && health.sickLeave === "yes") applySickDayAutoDefaults();
  }

  function saveDraft() {
    if (!els.dialog?.open || briefingDate !== todayKey() || !provisionalCompanion) return;
    const fields = [...els.form.querySelectorAll("input,select")].map((el,i) => ({i,value:el.value,checked:el.checked}));
    plannerState().checkInDraft={date:briefingDate,editing:conversationEditing,step:conversationStep,
      companion:{id:provisionalCompanion.id,variant:dialogueVariant(provisionalCompanion.id)},fields};
    app.saveState({source:"daily-checkin-draft",suppressUiRefresh:true});
  }
  function restoreDraft(draft) {
    const inputs=[...els.form.querySelectorAll("input,select")];
    (draft.fields||[]).forEach(({i,value,checked})=>{
      const el=inputs[i]; if(!el)return;
      if(el.type==="radio"||el.type==="checkbox")el.checked=Boolean(checked);
      else el.value=value;
    });
  }

  function readIntent() {
    const mode=radioValue("dailyInterestMode") || "unknown";
    const interests=mode==="selected" ? [...els.form.querySelectorAll('[name="dailyInterest"]:checked')].map(e=>e.value).filter(x=>INTERESTS.includes(x)) : [];
    const detail={};
    for (const group of interests) {
      const node=els.form.querySelector('[data-intent-group="'+group+'"]');
      if(!node)continue;
      detail[group]=Object.fromEntries([...node.querySelectorAll("select,input[type=text]")].map(e=>[e.name,e.value]).filter(([,v])=>v));
      const areas=[...node.querySelectorAll('input[type=checkbox]:checked')].map(e=>e.value);
      if(areas.length)detail[group].areas=areas;
    }
    return {style:radioValue("dailyStyle")||"unknown",mode,interests,detail};
  }
  function fillIntent(intent={}) {
    if(!intent)return;
    setRadio("dailyStyle",intent.style);
    setRadio("dailyInterestMode",intent.mode);
    els.form.querySelectorAll('[name="dailyInterest"]').forEach(el=>{el.checked=(intent.interests||[]).includes(el.value);});
    for(const [group,values] of Object.entries(intent.detail||{})){
      const node=els.form.querySelector('[data-intent-group="'+cssEscape(group)+'"]');
      node?.querySelectorAll("select,input[type=text]").forEach(el=>{el.value=values[el.name]||"";});
      node?.querySelectorAll('input[type=checkbox]').forEach(el=>{el.checked=(values.areas||[]).includes(el.value);});
    }
    updateIntentGroups();
  }
  function updateIntentGroups(input) {
    if(input?.name==="dailyInterest")setRadio("dailyInterestMode","selected");
    const mode=radioValue("dailyInterestMode");
    if(input?.name==="dailyInterestMode" && mode!=="selected")els.form.querySelectorAll('[name="dailyInterest"]').forEach(el=>{el.checked=false;});
    const {interests}=readIntent();
    els.form.querySelectorAll("[data-intent-group]").forEach(node=>{node.hidden=!interests.includes(node.dataset.intentGroup);});
  }

  function setRadio(name, value) {
    const input = els.form?.querySelector(`input[name="${name}"][value="${cssEscape(value)}"]`);
    if (input) input.checked = true;
  }

  function renderDialogCompanion(companion) {
    if (!els.dialogCompanion) return;
    const c = companion || companionById("luca");
    els.dialog?.classList.toggle("mina-chat-v271", c.id === "mina");
    els.dialog?.classList.toggle("character-chat-v302", c.id !== "luca" && c.id !== "guide");
    els.dialog?.classList.toggle("luca-monologue-v271", c.id === "luca");
    els.dialogCompanion.innerHTML = `
      <div id="dailyDialogAvatar" class="daily-dialog-avatar-v14 ${escAttr(c.id)}">${companionImage(c, true)}</div>
      <div><small>${esc(c.kicker)}</small><strong>${esc(c.name)}</strong><p id="dailyDialogLine">${esc(c.dialogLine)}</p></div>`;
  }

  function activeConversationSteps() {
    if (!els.form) return [];
    const all = [...els.form.querySelectorAll("[data-daily-question]")];
    const impact = radioValue("dailyPhysicalImpact") || "none";
    const illness = impact === "none" ? "no" : (radioValue("dailyIllness") || "");
    const sickLeave = radioValue("dailySickLeave") || "";
    const weekday = isWeekdayToday();
    const clearedSickDay = impact !== "none" && illness === "yes" && weekday && sickLeave === "yes";
    return all.filter(step => {
      const key = step.dataset.dailyQuestion;
      if (key === "details") return readIntent().interests.some(x=>x!=="work");
      if (key === "symptoms" || key === "illness") return impact !== "none";
      if (key === "sickLeave") return impact !== "none" && illness === "yes" && weekday;
      if (key === "sickLeaveWhy") return impact !== "none" && illness === "yes" && weekday && sickLeave === "no";
      // Calling in sick means the scheduled work/appointment load is cancelled for the day.
      // Capacity is still governed by sleep, energy, stress and illness; we simply stop asking
      // Luca to estimate obligations that no longer exist.
      if (key === "time" || key === "obligations") return !clearedSickDay;
      return true;
    });
  }

  function isWeekdayToday() {
    const day = new Date().getDay();
    return day >= 1 && day <= 5;
  }

  function stepAnswered(step) {
    if (!step) return false;
    const key = step.dataset.dailyQuestion;
    if (["style","interests","details"].includes(key)) return true;
    if (key === "symptoms") return Boolean(step.querySelector('input[name="dailySymptoms"]:checked'));
    return Boolean(step.querySelector("input[type='radio']:checked"));
  }

  function normalizeConditionalHealthForm() {
    const impact = radioValue("dailyPhysicalImpact") || "none";
    if (impact === "none") {
      els.form?.querySelectorAll('input[name="dailySymptoms"]').forEach(input => { input.checked = false; });
      const other = byId("dailySymptomOther"); if (other) other.value = "";
      setRadio("dailyIllness", "no");
      els.form?.querySelectorAll('input[name="dailySickLeave"], input[name="dailySickLeaveWhy"]').forEach(input => { input.checked = false; });
      const note = byId("dailySickLeaveNote"); if (note) note.value = "";
      clearSickDayAutoDefaults();
      return;
    }
    if (radioValue("dailyIllness") === "no") {
      els.form?.querySelectorAll('input[name="dailySickLeave"], input[name="dailySickLeaveWhy"]').forEach(input => { input.checked = false; });
      const note = byId("dailySickLeaveNote"); if (note) note.value = "";
      clearSickDayAutoDefaults();
    } else if (radioValue("dailySickLeave") !== "no") {
      els.form?.querySelectorAll('input[name="dailySickLeaveWhy"]').forEach(input => { input.checked = false; });
      const note = byId("dailySickLeaveNote"); if (note) note.value = "";
      if (radioValue("dailySickLeave") === "yes") applySickDayAutoDefaults();
      else clearSickDayAutoDefaults();
    } else {
      clearSickDayAutoDefaults();
    }
  }

  function applySickDayAutoDefaults() {
    if (!els.form) return;
    if (els.form.dataset.sickDayAutoCleared !== "true") {
      els.form.dataset.sickDayPreviousTime = radioValue("dailyTime") || "";
      els.form.dataset.sickDayPreviousObligations = radioValue("dailyObligations") || "";
      els.form.dataset.sickDayPreviousLoadNote = String(els.loadNote?.value || "");
    }
    els.form.dataset.sickDayAutoCleared = "true";
    setRadio("dailyTime", "plenty");
    setRadio("dailyObligations", "open");
    if (els.loadNote) els.loadNote.value = "";
  }

  function clearSickDayAutoDefaults() {
    if (!els.form || els.form.dataset.sickDayAutoCleared !== "true") return;
    const previousTime = els.form.dataset.sickDayPreviousTime || "";
    const previousObligations = els.form.dataset.sickDayPreviousObligations || "";
    els.form.querySelectorAll('input[name="dailyTime"], input[name="dailyObligations"]').forEach(input => { input.checked = false; });
    if (previousTime) setRadio("dailyTime", previousTime);
    if (previousObligations) setRadio("dailyObligations", previousObligations);
    if (els.loadNote) els.loadNote.value = els.form.dataset.sickDayPreviousLoadNote || "";
    delete els.form.dataset.sickDayAutoCleared;
    delete els.form.dataset.sickDayPreviousTime;
    delete els.form.dataset.sickDayPreviousObligations;
    delete els.form.dataset.sickDayPreviousLoadNote;
  }

  function showConversationStep(index) {
    if (!els.form) return;
    normalizeConditionalHealthForm();
    updateIntentGroups();
    const allSteps = [...els.form.querySelectorAll("[data-daily-question]")];
    const steps = activeConversationSteps();
    if (!steps.length) return;
    conversationStep = clamp(Number(index || 0), 0, steps.length - 1);

    allSteps.forEach(step => {
      const active = step === steps[conversationStep];
      step.classList.toggle("is-active-v271", active);
      step.setAttribute("aria-hidden", active ? "false" : "true");
    });

    steps.forEach((step, i) => {
      const number = step.querySelector("legend > span");
      if (number) number.textContent = String(i + 1).padStart(2, "0");
    });

    const key = steps[conversationStep]?.dataset.dailyQuestion || CONVERSATION_STEPS[conversationStep];
    const speaker = dialogueSpeaker(provisionalCompanion, key);
    if (activeDialogSpeaker !== speaker.id) {
      renderDialogCompanion(speaker);
      activeDialogSpeaker = speaker.id;
    }
    const prompt = conversationQuestion(speaker, key);
    const promptEl = steps[conversationStep]?.querySelector("legend strong");
    if (promptEl) promptEl.textContent = prompt;
    setDialogLine(prompt);
    setDialogPortraitMood("question", speaker);

    if (els.conversationCounter) els.conversationCounter.textContent = `${conversationStep + 1} of ${steps.length}`;
    if (els.conversationDots) {
      els.conversationDots.innerHTML = steps.map((_, i) => `<span class="${i < conversationStep ? "done" : i === conversationStep ? "active" : ""}"></span>`).join("");
    }
    if (els.conversationBack) els.conversationBack.classList.toggle("hidden", conversationStep === 0);
    updateConversationNext(stepAnswered(steps[conversationStep]), conversationStep === steps.length - 1);
  }

  function handleConversationAnswer(event) {
    const input = event.target;
    if (input?.closest?.("[data-intent-group], [data-daily-question=style], [data-daily-question=interests]")) {
      updateIntentGroups(input);
      const steps=activeConversationSteps(); updateConversationNext(true,conversationStep===steps.length-1);
      saveDraft(); return;
    }
    if (!(input instanceof HTMLInputElement)) return;
    const step = input.closest?.("[data-daily-question]");
    if (!step?.classList.contains("is-active-v271")) return;
    const key = step.dataset.dailyQuestion;
    const speaker = dialogueSpeaker(provisionalCompanion, key);
    if (input.type === "radio") {
      if (input.name === "dailyPhysicalImpact" && input.value !== "none") {
        els.form?.querySelectorAll('input[name="dailyIllness"], input[name="dailySickLeave"], input[name="dailySickLeaveWhy"]').forEach(option => { option.checked = false; });
      }
      normalizeConditionalHealthForm();
      const reaction = conversationReaction(speaker, key, input.value);
      if (reaction) setDialogLine(reaction);
      setDialogPortraitMood(reactionMood(key, input.value), speaker);
    } else if (key === "symptoms") {
      const count = step.querySelectorAll('input[name="dailySymptoms"]:checked').length;
      setDialogLine(conversationSymptomReaction(speaker, count));
      setDialogPortraitMood("low", speaker);
    }
    const steps = activeConversationSteps();
    const currentIndex = Math.max(0, steps.indexOf(step));
    conversationStep = currentIndex;
    updateConversationNext(stepAnswered(step), currentIndex === steps.length - 1);
    saveDraft();
  }

  function continueConversation() {
    if (!els.form) return;
    const steps = activeConversationSteps();
    const current = steps[conversationStep];
    if (!stepAnswered(current)) return;
    if (conversationStep >= steps.length - 1) {
      reflectionRequested = false;
      els.form.requestSubmit();
      return;
    }
    showConversationStep(conversationStep + 1);
    saveDraft();
  }

  function updateConversationNext(answered, finalStep) {
    if (!els.conversationNext) return;
    const reflection = byId("dailyConversationReflect");
    reflection?.classList.toggle("hidden", !finalStep);
    if (reflection) reflection.disabled = !answered;
    els.conversationNext.disabled = !answered;
    if (!answered) {
      els.conversationNext.textContent = "Choose an answer";
      return;
    }
    if (finalStep) {
      const reward = todayRecord()?.checkIn ? null : projectedCheckInReward();
      els.conversationNext.textContent = conversationEditing
        ? "Save changes ✦"
        : `Finish check-in${reward ? ` · +${formatEnergy(reward.storyEnergy)} 🔥 · +${reward.xp} XP · +${reward.coins || 0} 🪙` : ""}`;
      return;
    }
    els.conversationNext.textContent = "Continue →";
  }

  function dialogueSpeaker(companion) { return companion || companionById("guide"); }

  function conversationQuestion(companion, key) {
    const id = dialogueSpeaker(companion).id;
    const variant = dialogueVariant(id);
    if (INTENT_QUESTIONS[key]) return INTENT_QUESTIONS[key][variant];
    if (SHARED_PLANNING_KEYS.has(key)) return PLANNING_QUESTIONS[id === "guide" ? "kirishima" : id][key][variant];
    if (variant && EXTRA_QUESTIONS[id]?.[key]) return EXTRA_QUESTIONS[id][key][variant-1];
    if (id === "guide") return variant && EXTRA_QUESTIONS.kirishima[key] ? EXTRA_QUESTIONS.kirishima[key][variant-1] : HEALTH_COPY[key]?.question || CHECKIN_COPY.kirishima[key]?.question || "How are you doing?";
    return CHECKIN_COPY[id]?.[key]?.question || CHECKIN_HEALTH_COPY[id]?.[key]?.question || HEALTH_COPY[key]?.question || "How are you doing?";
  }

  function conversationReaction(companion, key, value) {
    const id = dialogueSpeaker(companion).id;
    const variant = dialogueVariant(id);
    if (SHARED_PLANNING_KEYS.has(key)) {
      const context = key === "gentle" ? (value === "yes" ? "gentle" : "regular")
        : ["none","little","help","busy"].includes(value) ? "limited" : "room";
      return PLANNING_REACTIONS[id === "guide" ? "kirishima" : id][context][(variant + (key === "obligations" ? 1 : 0)) % 3];
    }
    const base=CHECKIN_COPY[id]?.[key]?.reactions?.[value] || CHECKIN_HEALTH_COPY[id]?.[key]?.reactions?.[value] || HEALTH_COPY[key]?.reactions?.[value];
    if (!variant && base) return base;
    const label=LABELS[key]?.[value] || (key==="physicalImpact" ? HEALTH_LABELS.impact[value] : HEALTH_LABELS[key]?.[value]) || value;
    const low=["rough","meh","bad","fumes","low","high","overload","strong","moderate"].includes(value);
    const good=["good","great","fine","lots","calm","none"].includes(value);
    const emphasis=key==="sleep"?"rest":key==="energy"?"energy":key==="stress"?"mental space":key==="mood"?"how you feel":key==="physicalImpact"?"your body":"what's happening";
    const tone = ({
      mina:low?["Oof, that matters. Let's leave room for "+emphasis+".","Okay, extra kindness today. No pretending it's easy."]:good?["Oh, nice! Let's enjoy that without spending it all.","Love that for you. We can keep the day flexible."]:["Gotcha — {label}. Let's account for "+emphasis+".","Okay, {label}. No need to turn that into a big thing."],
      kirishima:low?["That's a lot to carry. Let's not add unnecessary pressure.","Alright, we'll make room for "+emphasis+". You don't need to push through."]:good?["Glad to hear it. There's room to choose what you enjoy.","Nice. Let's keep some of that breathing room."]:["Alright, {label}. We can work with that.","Thanks for telling me. We'll account for "+emphasis+"."],
      bakugo:low?["Then don't plan like nothing's wrong.","Got it. Scale things to what you've actually got."]:good?["Good. Doesn't mean you have to spend all of it.","Fine. Pick what fits, not what sounds impressive."]:["{label}. Fine. That's what we're working with.","Got it: {label}. Account for that."],
      luca:["{label}. I'll account for "+emphasis+".","Noted: {label}. No need to overthink it."],
      guide:["{label}. Noted for today's plan.","We'll account for {label}."]
    })[id] || ["{label}. Noted.","{label}. Noted."];
    return tone[Math.max(0,variant-1)].replace("{label}",label);
  }

  function conversationSymptomReaction(companion, count) {
    if (!count) return conversationQuestion(companion, "symptoms");
    return ({mina:"Got it, we'll make room for that.",kirishima:"Thanks for telling me. Anything else?",bakugo:"Noted. Anything else?",guide:"Noted. Select anything else that applies.",luca:"Noted. Anything else?"})[companion.id];
  }

  function setDialogLine(text) {
    const line = byId("dailyDialogLine");
    if (line) line.textContent = text;
  }

  function reactionMood(key, value) {
    if (key === "gentle") return value === "yes" ? "warm" : "neutral";
    if (["great", "good", "lots", "plenty", "open", "calm", "no"].includes(value)) return "positive";
    if (["rough", "bad", "fumes", "help", "overload", "high", "yes"].includes(value)) return "low";
    if (["meh", "low", "busy", "medium"].includes(value)) return "skeptical";
    return key === "gentle" ? "warm" : "neutral";
  }

  function setDialogPortraitMood(mood, speaker = provisionalCompanion) {
    const img = byId("dailyDialogAvatar")?.querySelector("img");
    if (!img || !speaker || speaker.id==="guide") return;
    if (speaker.id === "mina") {
      img.src = mood === "positive"
        ? uiThumb("assets/story/sprites/mina_excited.png")
        : mood === "skeptical"
          ? uiThumb("assets/story/sprites/mina_teasing.png")
          : mood === "question"
            ? uiThumb("assets/story/sprites/mina_curious.png")
            : uiThumb("assets/story/sprites/mina_neutral.png");
      return;
    }
    if (speaker.id === "kirishima") {
      img.src = mood === "positive" || mood === "warm"
        ? uiThumb("assets/story/characters/kirishima-happy.png")
        : mood === "skeptical" || mood === "low"
          ? uiThumb("assets/story/characters/kirishima-serious.png")
          : uiThumb("assets/story/characters/kirishima-neutral.png");
      return;
    }
    if (speaker.id === "bakugo") {
      img.src = mood === "positive" || mood === "warm"
        ? uiThumb("assets/story/characters/bakugo-proud.webp")
        : mood === "skeptical" || mood === "low"
          ? uiThumb("assets/story/characters/bakugo-annoyed.webp")
          : uiThumb("assets/story/characters/bakugo-neutral.webp");
      return;
    }
    img.src = mood === "positive" || mood === "warm"
      ? uiThumb("assets/story/portraits/luca_warm.png")
      : mood === "skeptical" || mood === "low"
        ? uiThumb("assets/story/portraits/luca_skeptical.png")
        : uiThumb("assets/story/portraits/luca_neutral.png");
  }

  function closeBriefing() {
    if (els.dialog?.open) {saveDraft();els.dialog.close();}
  }

  function normalizedHealth(checkIn) {
    const raw = checkIn?.health && typeof checkIn.health === "object" ? checkIn.health : {};
    const impact = ["none", "mild", "moderate", "strong"].includes(raw.impact) ? raw.impact : "none";
    const symptoms = Array.isArray(raw.symptoms) ? raw.symptoms.filter(key => HEALTH_LABELS.symptoms[key]) : [];
    const illness = impact === "none" ? "no" : (["yes", "no"].includes(raw.illness) ? raw.illness : "no");
    return {
      impact, symptoms, other: String(raw.other || ""), illness,
      sickLeave: ["yes", "no", "not-needed"].includes(raw.sickLeave) ? raw.sickLeave : "",
      sickLeaveWhy: Object.hasOwn(HEALTH_LABELS.sickLeaveWhy, raw.sickLeaveWhy) ? raw.sickLeaveWhy : "",
      sickLeaveNote: String(raw.sickLeaveNote || ""),
      dayCleared: Boolean(raw.dayCleared || (illness === "yes" && raw.sickLeave === "yes"))
    };
  }

  function readHealthForm() {
    const impact = radioValue("dailyPhysicalImpact") || "none";
    if (impact === "none") return { impact: "none", symptoms: [], other: "", illness: "no", sickLeave: "", sickLeaveWhy: "", sickLeaveNote: "" };
    const symptoms = [...(els.form?.querySelectorAll('input[name="dailySymptoms"]:checked') || [])].map(input => input.value).filter(key => HEALTH_LABELS.symptoms[key]);
    const illness = radioValue("dailyIllness") || "no";
    const sickLeave = illness === "yes" && isWeekdayToday() ? radioValue("dailySickLeave") : "";
    return {
      impact, symptoms, other: String(byId("dailySymptomOther")?.value || "").trim(), illness, sickLeave,
      sickLeaveWhy: sickLeave === "no" ? radioValue("dailySickLeaveWhy") : "",
      sickLeaveNote: sickLeave === "no" ? String(byId("dailySickLeaveNote")?.value || "").trim() : "",
      dayCleared: illness === "yes" && sickLeave === "yes"
    };
  }

  function healthRecoveryNeed(checkIn) {
    const health = normalizedHealth(checkIn);
    let need = ({ none: 0, mild: 1, moderate: 2, strong: 3 })[health.impact] || 0;
    if (health.illness === "yes") need += 1.25;
    // A called-out sick day is intentionally recovery-first. Clearing work/appointments
    // removes obligations; it does not magically turn illness into spare productivity capacity.
    if (health.dayCleared) need = Math.max(need, 2.5);
    return clamp(need, 0, 4);
  }

  function isPassiveRecoveryQuest(quest) {
    return ["recovery-meditation", "recovery-body-scan", "recovery-breathing", "recovery-lie-down"].includes(String(quest?.systemRole || ""));
  }

  function isMovementRecoveryQuest(quest) {
    return ["recovery-stretch", "recovery-yoga", "mobility-break", "gentle-walk", "fresh-air-break"].includes(String(quest?.systemRole || ""));
  }

  function saveBriefing(event) {
    event.preventDefault();
    if (!els.form?.reportValidity()) return;
    if (briefingDate !== todayKey()) { app.showToast?.("It is a new day. Please reopen the check-in."); els.dialog.close(); return; }

    const health = readHealthForm();
    const clearedSickDay = health.dayCleared === true;
    const checkIn = {
      mood: radioValue("dailyMood"),
      sleep: radioValue("dailySleep"),
      energy: radioValue("dailyEnergy"),
      health,
      stress: radioValue("dailyStress"),
      time: clearedSickDay ? "plenty" : radioValue("dailyTime"),
      obligations: clearedSickDay ? "open" : radioValue("dailyObligations"),
      loadNote: clearedSickDay ? "" : String(els.loadNote?.value || "").trim(),
      gentle: radioValue("dailyGentleChoice") === "yes",
      intent: readIntent()
    };

    const planner = plannerState();
    const key = todayKey();
    const existing = planner.days[key] || {};
    const chosenCompanion = provisionalCompanion || companionForDate();
    const companion = chosenCompanion;
    const day = {
      ...existing,
      date: key,
      checkIn,
      companion: existing.checkIn && existing.companion ? existing.companion : { id: companion.id, variant: dialogueVariant(companion.id, key),
        phase: companionPhase(companion.id) },
      createdAt: existing.createdAt || Date.now(),
      updatedAt: Date.now(),
      rerollHistory: existing.rerollHistory || { focus: [], joy: [], gentle: [] },
      batchIndex: Math.max(1, Number(existing.batchIndex || 1)),
      batchHistory: Array.isArray(existing.batchHistory) ? existing.batchHistory : [],
      batchReward: existing.batchReward || null,
      batchClearedAt: existing.batchClearedAt || null
    };

    // Once a batch has been cleared, its three finished picks are part of today's
    // reward history. Editing the check-in must not silently swap those picks
    // while leaving the already-paid batch reward attached to them.
    day.picks = buildPicks(checkIn, existing.picks || [], day.rerollHistory);
    const firstCheckIn = !existing.checkIn;
    if (firstCheckIn) {
      day.economyPlanVersion=1;
      const streak = checkInStreakOnCompletion(planner, key);
      const requestedXP = checkInXPForStreak(streak);
      const requestedStoryEnergy = checkInStoryEnergyForStreak(streak);
      const requestedCoins = checkInCoinsForStreak(streak);
      const reward = app.awardActivity?.({
        source: "daily-checkin",
        sourceId: key,
        label: "Daily check-in",
        xp: requestedXP,
        realmXP: 0,
        statXP: 0,
        coins: requestedCoins,
        storyEnergyBase: requestedStoryEnergy,
        progressionRelevant: false,
        at: new Date().toISOString(),
        metadata: { streak, checkIn: true, dailyLoopReward: true }
      }) || { xp: requestedXP, storyEnergy: requestedStoryEnergy, rawStoryEnergy: requestedStoryEnergy, coins: requestedCoins };
      day.checkInReward = {
        xp: Number(reward.xp || 0),
        storyEnergy: Number(reward.storyEnergy || 0),
        rawStoryEnergy: Number(reward.rawStoryEnergy || requestedStoryEnergy),
        coins: Number(reward.coins || 0),
        storyEnergyVersion: 2,
        coinVersion: 1,
        streak,
        eventId: reward.eventId || null,
        awardedAt: Date.now()
      };
    } else if (existing.checkInReward) {
      day.checkInReward = existing.checkInReward;
    }

    planner.days[key] = day;
    if (firstCheckIn) recordCompanion(planner, key, companion.id);
    // No second questionnaire or separate reflection record. Sync the existing dated entry.
    window.LifeRPGJournal?.syncCheckIns?.();
    const previousDraft=planner.checkInDraft;
    delete planner.checkInDraft;
    const saved = persist(firstCheckIn ? "daily-checkin-create" : "daily-briefing-edit");
    const openReflection = reflectionRequested;
    reflectionRequested = false;
    if (saved === false) {
      planner.checkInDraft=previousDraft;
      app.showToast?.("Check-in save could not be confirmed. Retry before opening the journal.");
      return;
    }
    els.dialog?.close();
    if (firstCheckIn) {
      app.renderAll?.();
      const reward = day.checkInReward;
      app.showToast?.(`Daily check-in · +${formatEnergy(reward?.storyEnergy || 0)} Story Energy · +${Number(reward?.xp || 0)} XP · +${Number(reward?.coins || 0)} 🪙 · ${Number(reward?.streak || 1)} day streak`);
      // Reflection remains an intentional Journal action, never an automatic redirect.
    }
    if (openReflection) openDailyReflection(key);
    else requestAnimationFrame(() => els.panel?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function openDailyReflection(date = todayKey()) {
    if (!plannerState().days[date]?.checkIn) return false;
    if (!window.LifeRPGJournal?.promptAfterCheckIn) { app.showToast?.("Journal is not ready yet. Try again in a moment."); return false; }
    return window.LifeRPGJournal.promptAfterCheckIn("luca", date);
  }

  function radioValue(name) {
    return els.form?.querySelector(`input[name="${name}"]:checked`)?.value || "";
  }

  function buildPicks(checkIn, previousPicks = [], rerollHistory = {}, globalExcluded = new Set()) {
    const quests = eligibleQuests();
    const adventures = eligibleAdventures();
    const books = eligibleBooks();
    const games = eligibleGames();
    const kotoba = eligibleKotobaActivities();
    const japaneseMedia = eligibleJapanesePractice();


    const picked = previousPicks.filter(pick => pickCompletion(pick).done);
    const used = new Set(picked.map(pick => sourceKey(pick.sourceType || "quest", pick.sourceId)));
    const usedTypes = picked.map(pick => pick.sourceType || "quest");
    const usedRealms = picked.map(pickRealm).filter(Boolean);
    const usedGroups = picked.map(pick => plannerGroup(pick.sourceType || "quest", sourceItemForCandidate(pick.sourceType || "quest",pick.sourceId))).filter(Boolean);
    let remaining = TIME_BUDGET[checkIn.time] ?? 30;
    const previousBySlot = Object.fromEntries(previousPicks.map(p => [p.slot, p]));

    for (const slot of (holidayToday() || effectiveCapacity(checkIn) < 1 ? slotsForCheckIn(checkIn).sort((a,b)=>["joy","gentle","focus"].indexOf(a)-["joy","gentle","focus"].indexOf(b)) : slotsForCheckIn(checkIn))) {
      if (picked.some(pick => pick.slot === slot)) continue;
      const previous = previousBySlot[slot];
      const excluded = new Set([...Object.values(rerollHistory||{}).flat(), ...globalExcluded]);
      const candidate = chooseSourceCandidate(slot, checkIn, quests, adventures, books, games, kotoba, japaneseMedia, used, excluded, previous, usedTypes, usedRealms, usedGroups, remaining);
      if (!candidate) continue;
      remaining = Math.max(0, remaining - candidateMinutes(candidate.sourceType,candidate.item,slot,checkIn));
      used.add(sourceKey(candidate.sourceType, candidate.item.id));
      usedTypes.push(candidate.sourceType);
      usedRealms.push(sourceRealm(candidate.sourceType, candidate.item));
      const group = plannerGroup(candidate.sourceType, candidate.item);
      if (group) usedGroups.push(group);
      picked.push(makePickFromCandidate(slot, candidate, checkIn, previous));
    }

    return picked.sort((a,b)=>["focus","joy","gentle"].indexOf(a.slot)-["focus","joy","gentle"].indexOf(b.slot));
  }

  function slotsForCheckIn(checkIn) {
    const capacity = effectiveCapacity(checkIn);
    const heavyFixedLoad = checkIn.obligations === "help" || (checkIn.obligations === "busy" && ["none", "little"].includes(checkIn.time));
    const recoveryNeed = healthRecoveryNeed(checkIn);
    const veryLow = checkIn.gentle || capacity < 0.95 || checkIn.energy === "fumes" || recoveryNeed >= 2.5;
    const slots = [];

    // Illness/strong symptoms are load, not spare capacity. The planner removes effort
    // before it removes recovery; a sick day should not manufacture a productivity Anchor.
    if (checkIn.intent?.style !== "cozy" && recoveryNeed < 2.5 && !heavyFixedLoad && !(veryLow && ["none", "little"].includes(checkIn.time))) slots.push("focus");
    slots.push("joy");
    if ((checkIn.time !== "none" || recoveryNeed >= 2) && !(heavyFixedLoad && veryLow && recoveryNeed < 2)) slots.push("gentle");
    return slots;
  }

  function questTargetValue(quest) {
    const value = Number(quest?.units ?? quest?.target ?? 1);
    return Number.isFinite(value) && value > 0 ? value : 1;
  }

  function isVariableQuest(quest) {
    return quest?.xpMode === "Variable by Units" || quest?.xpMode === "Batch by Units" || quest?.questType === "Unit Batch" || quest?.mode === "variable";
  }

  function questPriority(quest) {
    if (quest?.priority) return String(quest.priority);
    if (quest?.energy === "Low Energy") return "Low Energy";
    if (quest?.energy === "Boss") return "Must Do";
    return "Optional";
  }

  function planningEffort(quest) {
    const explicit = String(quest?.planningEffort || "").toLowerCase();
    if (["low", "medium", "high"].includes(explicit)) return explicit;
    if (quest?.energy === "Low Energy") return "low";
    if (quest?.energy === "Boss") return "high";
    return "medium";
  }

  function planningEffortLabel(quest) {
    const effort = planningEffort(quest);
    return effort === "low" ? "Low effort" : effort === "high" ? "High effort" : "Medium effort";
  }

  function questPreference(id) {
    const value = plannerState().questPreferences?.[id];
    return value?.mode === "pause" && Number(value.until) <= Date.now() ? "normal" : value?.mode || "normal";
  }

  function questPreferenceMarkup(id) {
    const current = questPreference(id);
    return `<label class="muted">Suggestions <select aria-label="Quest suggestion preference" data-quest-preference="${escAttr(id)}">${[["normal","Normal"],["love","Love · more often"],["pause","Pause for 7 days"],["never","Never suggest"]].map(([value,label])=>`<option value="${value}" ${current===value?"selected":""}>${label}</option>`).join("")}</select></label>`;
  }

  function setQuestPreference(id, mode) {
    if (!findQuest(id) || !["normal","love","pause","never"].includes(mode)) return false;
    const planner = plannerState();
    const previous = {...planner.questPreferences};
    planner.questPreferences = {...previous};
    if (mode === "normal") delete planner.questPreferences[id];
    else planner.questPreferences[id] = {mode, ...(mode==="pause"?{until:Date.now()+7*86400000}:{})};
    if (app.saveState({source:"quest-suggestion-preference", recoverOnFailure:false}) === false) {
      planner.questPreferences = previous;
      return false;
    }
    app.renderAll?.();
    render();
    return true;
  }

  document.addEventListener("change", event => {
    const input=event.target.closest?.("[data-quest-preference]");
    if (input) setQuestPreference(input.dataset.questPreference,input.value);
  });

  function concreteQuestContext(quest, checkIn={}, expected=null) {
    if (!quest) return null;
    if (/sort \/ declutter files/i.test(quest.name)) return {kind:"digital-review",id:"downloads-review",label:"Review three downloads",goal:"Review three not-yet-reviewed downloads and decide where each belongs. Log only files you reviewed; nothing is moved or deleted automatically.",minutes:5,units:3};
    return window.LifeRPGSmartQuests?.recommendationContext?.(quest,checkIn,expected) || null;
  }

  function isQuestRecommendationReady(quest) {
    if (!quest) return false;
    const role = String(quest.systemRole || "").toLowerCase();
    if (["new-hairstyle","makeup-look"].includes(role)) return !!(concreteQuestContext(quest)||concreteQuestContext(quest,{intent:{detail:{beauty:{kind:"getting-ready"}}}}));
    if (["curiosity-dive","explain-it-back","recovery-stretch","mobility-break"].includes(role)) return !!concreteQuestContext(quest);
    // Craft projects are represented by their existing Adventure step, not a second paid quest.
    if (role==="craft-session") return false;
    if (quest.recommendationReady === false) return false;
    if (quest.recommendationReady === true) return true;
    if (window.LifeRPGNativeActions?.actionInfoForQuest?.(quest)) return true;
    if (["bunpro-lesson", "bunpro-reviews", "shadowing", "recovery-yoga", "curiosity-dive", "explain-it-back"].includes(role)) return false;
    // Concrete timers, quantities and named actions are still actionable without
    // a special studio. Vague language/content prompts are intentionally excluded.
    if (String(quest.realm || "") === "Japanese" && !window.LifeRPGNativeActions?.actionInfoForQuest?.(quest)) return false;
    return Boolean(String(quest.completionHint || "").trim() && (isTimedQuest(quest) || questTargetValue(quest) > 0));
  }

  function questExclusion(quest) {
    if (!quest?.id || !quest.name) return "missing identity";
    if (quest.manualStatus === "Archived" || quest.active === false || quest.hidden) return "archived, inactive or hidden";
    if (quest.plannerEligible === false) return "planner disabled";
    if (["never","pause"].includes(questPreference(quest.id))) return questPreference(quest.id)==="never"?"never suggest":"temporarily paused by preference";
    if(looksLikeGenericReadingQuest(quest) && eligibleBooks().some(b=>b.status!=="paused" && bookRoleMeta(b.role).realm===quest.realm))return "represented by a concrete reading item";
    if(looksLikeGenericGamingQuest(quest) && eligibleGames().some(g=>g.status!=="paused"))return "represented by a concrete game";
    if ((app.getState().habits?.items||[]).some(h=>h.active!==false && h.linkedQuestId===quest.id)) return "already an active habit";
    if (quest.systemRole==="craft-session") return "represented by concrete Adventure steps";
    if (!isQuestRecommendationReady(quest)) return "no executable recommendation adapter";
    const availability = app.getQuestAvailability?.(quest);
    if(availability && !availability.available)return availability.reason||"not available";
    if(isSuggestionSnoozed(sourceKey("quest",quest.id)))return "temporarily paused";
    return "";
  }

  function eligibleQuests() {
    return (app.getQuestCatalog?.() || []).filter(q=>!questExclusion(q));
  }

  function intentCategory(type,item) {
    const realm=sourceRealm(type,item);
    if(type==="book")return "reading";
    if(type==="game")return "gaming";
    if(type==="series")return "watching";
    if(type==="kotoba"||type==="japanese-media")return "learning";
    const name=String(item?.systemRole||"")+" "+String(item?.name||item?.title||"");
    if (type==="quest" && /hairstyle|makeup|beauty/i.test(name))return "beauty";
    if(type==="quest" && looksLikeGenericReadingQuest(item))return "reading";
    if(type==="quest" && looksLikeGenericGamingQuest(item))return "gaming";
    if(type==="quest" && /episode|watching|watch a/i.test(name))return "watching";
    if(["Home","Work"].includes(realm))return realm==="Home"?"home":"work";
    if(["Health","Recovery"].includes(realm))return "bodyCare";
    if(["Knowledge","Japanese"].includes(realm))return "learning";
    if(type==="adventure" || /craft|scrapbook|drawing|coloring|writing|creative|songwriting/i.test(name))return "creative";
    return ""; // do not manufacture a genre or interest for an unclassified activity
  }

  function intentExclusion(type,item,checkIn) {
    const intent=checkIn.intent||{}, detail=intent.detail||{}, category=intentCategory(type,item);
    const selected=Array.isArray(intent.interests)?intent.interests:[];
    const label=String(item?.name||item?.title||"").toLowerCase(), role=String(item?.systemRole||"");
    if (!item || item.hidden || item.active===false || (item.status==="paused" && !(type==="game" && detail.gaming?.kind==="resume") && !(type==="series" && ["rewatch","comfort","background"].includes(detail.watching?.kind))) || item.manualStatus==="Archived")return "unavailable or paused";
    if(intent.mode==="none")return "no suggestions requested";
    if(intent.mode==="selected" && !selected.includes(category) && !(type==="adventure" && selected.includes("learning") && ["practical","creative"].includes(detail.learning?.kind)))return "outside selected interests";
    if(category==="home" && detail.home?.willing==="no")return "no consent to clean";
    if(category==="home" && intent.mode==="selected" && detail.home?.willing!=="yes")return "home action not confirmed";
    if(category==="home" && detail.home?.areas?.length) {
      const area=detail.home.areas;
      if(/file|digital/.test(label) && !area.includes("digital-clutter"))return "different home area";
      if(area.every(x=>x==="digital-clutter") && !/file|digital/.test(label))return "different home area";
    }
    if(category==="home" && /sort \/ declutter files/.test(label) && !detail.home?.areas?.includes("digital-clutter"))return "digital review not requested";
    if(category==="reading") {
      const pref=detail.reading;
      const isFun=type==="book"?(item.role||"fun")==="fun":sourceRealm(type,item)==="Hobbies";
      if(pref?.extra==="no")return "no additional reading requested";
      if(isFun && app.getState().bookLibrary?.eveningFunRoutine===true && pref?.extra!=="yes")return "usual evening fun reading — no extra suggestion requested";
    }
    if(type==="book") {
      const pref=detail.reading;
      if(pref?.purpose && (item.role||"fun")!==pref.purpose)return "different reading purpose";
    }
    if(type==="quest" && category==="reading" && detail.reading?.purpose)return "use a concrete book for the selected purpose";
    if(type==="game"){
      const pref=detail.gaming;
      if(pref?.kind==="familiar" && !["playing","endless"].includes(item.status))return "not a familiar active game";
      if(pref?.kind==="resume" && item.status!=="paused")return "not a paused game";
      if(pref?.kind==="new" && item.status!=="backlog")return "not a new game";
      if(pref?.genre && ![item.genre,...(Array.isArray(item.genres)?item.genres:[])].filter(Boolean).some(g=>String(g).toLowerCase().includes(pref.genre.trim().toLowerCase())))return "genre not matched";
    }
    if(type==="quest" && ((category==="gaming" && (detail.gaming?.kind || detail.gaming?.genre || detail.gaming?.minutes)) || (category==="watching" && detail.watching?.kind)))return "use a concrete saved title";
    if(type==="series"){
      const kind=detail.watching?.kind;
      if(kind==="continue" && item.status!=="watching")return "not currently watching";
      if(kind==="new" && item.status!=="want")return "not a new series";
      if(!seriesRecommendation(item,checkIn))return "no matching viewing session";
    }
    if(category==="beauty" && /new-hairstyle|makeup-look/.test(role) && !concreteQuestContext(item,checkIn))return "no suitable saved look";
    if(category==="learning" && detail.learning?.kind){
      const k=detail.learning.kind, realm=sourceRealm(type,item);
      if(k==="language" && realm!=="Japanese")return "not a language activity";
      if(k==="knowledge" && realm!=="Knowledge")return "not a knowledge activity";
      if(k==="curiosity" && !/curiosity/.test(role))return "no concrete curiosity topic adapter";
      if(["practical","creative"].includes(k) && type!=="adventure")return "not a practical project";
    }
    const health=normalizedHealth(checkIn);
    const movement=type==="quest"&&(isMovementRecoveryQuest(item)||/stretch|mobility|walk|yoga|workout|gym|run/i.test(label));
    const gentleMovement=type==="quest"&&/mobility-break|recovery-stretch/.test(role);
    const freshAir=type==="quest"&&/fresh.air/.test(label+" "+role);
    const care=detail.bodyCare?.kind;
    if(category==="bodyCare" && care==="comfort" && (movement||freshAir))return "comfort requested";
    if(category==="bodyCare" && care==="gentle-movement" && !gentleMovement)return "gentle mobility requested";
    if(category==="bodyCare" && care==="fresh-air" && !freshAir)return "fresh air requested";
    if(movement && (health.illness==="yes"||health.impact==="strong"||health.symptoms.includes("periodCramps") && intent.style==="cozy"))return "movement unsuitable for stated symptoms";
    if((intent.style==="cozy" || checkIn.gentle || ["low","fumes"].includes(checkIn.energy)) && sourceEffortLabel(type,item).toLowerCase().startsWith("high"))return "too demanding for preferred day";
    if(intent.style==="cozy" && (movement&&!gentleMovement||category==="work"||category==="home") && !selected.includes(category))return "does not fit cozy day";
    return "";
  }

  function intentScore(type,item,checkIn) {
    const intent=checkIn.intent||{}, category=intentCategory(type,item), selected=intent.interests||[];
    let score=intent.mode==="selected" && selected.includes(category)?5:0;
    if((!intent.mode||intent.mode==="unknown") && ["home","work"].includes(category))score-=2;
    const health=normalizedHealth(checkIn), care=intent.detail?.bodyCare?.kind;
    if(intent.style==="cozy" && ["reading","watching","gaming","creative"].includes(category))score+=3;
    if(intent.style==="active" && category==="bodyCare" && type==="quest" && isMovementRecoveryQuest(item))score+=2;
    if(type==="quest" && /recovery-lie-down/.test(item.systemRole||"") && care!=="comfort")score-=3;
    if(health.symptoms.includes("neckShoulderPain") && selected.includes("bodyCare") && (!care||care==="gentle-movement") && type==="quest" && item.systemRole==="mobility-break")score+=5;
    if(health.symptoms.includes("periodCramps") && ["reading","watching","gaming","creative"].includes(category))score+=2;
    if(category==="creative" && intent.detail?.creative?.activity && String(item.name||"").toLowerCase().includes(intent.detail.creative.activity.trim().toLowerCase()))score+=3;
    if(category==="beauty" && intent.detail?.beauty?.activity && String(item.name||"").toLowerCase().includes(intent.detail.beauty.activity.trim().toLowerCase()))score+=3;
    return score;
  }

  function intentReason(type,item,checkIn,minutes) {
    const category=intentCategory(type,item), intent=checkIn.intent||{};
    const parts=[];
    if(intent.mode==="selected" && intent.interests?.includes(category))parts.push("Matches your interest in "+INTENT_LABELS[category]+".");
    if(intent.style==="cozy" && ["reading","watching","gaming","creative"].includes(category))parts.push("Fits your cozy-day preference.");
    if(type==="quest" && item.systemRole==="mobility-break" && normalizedHealth(checkIn).symptoms.includes("neckShoulderPain"))parts.push("Optional gentle movement, only if comfortable and pain-free.");
    if(minutes>0 && parts.length)parts.push("About "+Math.ceil(minutes)+" min.");
    return parts.join(" ");
  }

  // Read-only developer audit, no health answers or logs are emitted automatically.
  function auditCandidates(checkIn={}) {
    return (app.getQuestCatalog?.()||[]).map(item=>{
      const reason=questExclusion(item)||intentExclusion("quest",item,checkIn);
      const slots=Object.keys(SLOTS).map(slot=>({slot,reason:reason||(!sourceAllowedForSlot("quest",item,slot,checkIn)?"slot or safety mismatch":candidateMinutes("quest",item,slot,checkIn)>(TIME_BUDGET[checkIn.time]??30)?"time budget":"eligible")}));
      return {id:item.id,category:intentCategory("quest",item),slots};
    });
  }

  function eligibleKotobaActivities() {
    const root = app.getState();
    const state = root.integrations?.kotoba || {};
    if (!state.enabled) return [];
    const counts = state.dueSnapshot?.counts || {};
    const total = Math.max(0, Number(counts.vocabularyCore || 0)) + Math.max(0, Number(counts.vocabularyMining || 0)) + Math.max(0, Number(counts.grammar || 0)) + Math.max(0, Number(counts.particles || 0));
    const active = state.quickSession?.status === "active";
    const items = [];
    if (total > 0 || active) {
      const amount = active ? Math.max(1, Number(state.quickSession?.tasks?.length || 5)) : Math.min(total, total <= 5 ? 5 : 10);
      items.push({ id: "reviews", kind: "reviews", title: active ? "Resume Kotoba Quick Study" : `Kotoba Quick Study · ${amount} reviews`, realm: "Japanese", due: total, amount, minutes: amount <= 5 ? 8 : 15, effort: "low" });
    }
    items.push({ id: "dungeon", kind: "dungeon", title: "Kotoba Dungeon · 1 run", realm: "Japanese", minutes: 15, effort: "medium" });
    return items;
  }

  function eligibleJapanesePractice() {
    const apiItems = window.LifeRPGJapanesePractice?.eligibleItems?.();
    if (Array.isArray(apiItems)) return apiItems;
    const items = app.getState().japanesePracticeLibrary?.items;
    return Array.isArray(items) ? items.filter(item => item?.id && item?.title && item?.url && item.status === "active" && Array.isArray(item.practiceModes) && item.practiceModes.length) : [];
  }

  function eligibleAdventures() {
    const items = app.getState().sideAdventures?.items;
    return Array.isArray(items) ? items.filter(item => item && item.id && item.name && item.status === "active" && String(item.nextAction || "").trim() && (item.roadmapManaged === false || !item.roadmap?.length || item.roadmap.some(step => step.status === "pending"))) : [];
  }

  function isEligibleBook(book) {
    if (!book?.id || !book.title || !(["reading","paused"].includes(book.status) || (["owned","want"].includes(book.status) && (book.ownership === "owned" || (book.status === "owned" && book.ownership !== "unowned"))))) return false;
    if (!book.kind || book.kind === "book") return !(Number(book.totalPages) > 0 && Number(book.currentPage) >= Number(book.totalPages));
    const volumes = book.kind !== "fanfiction" && book.progressUnit === "volumes";
    const current = Number(volumes ? book.currentVolume : book.currentChapter) || 0;
    const available = Number(volumes ? book.totalVolumes : book.totalChapters) || 0;
    return !(available > 0 && current >= available);
  }

  function eligibleBooks() {
    return (app.getState().bookLibrary?.items || []).filter(isEligibleBook);
  }

  function isEligibleGame(game) {
    return game?.id && game.title && game.owned !== false && ["playing","endless","paused","backlog"].includes(game.status);
  }

  function adventureActionId(item) {
    return item?.roadmapManaged !== false && item?.roadmap?.length ? item.roadmap.find(step => step.status === "pending")?.id || null : item?.nextActionId || null;
  }

  function bookTasteSignal(book) {
    const books = app.getState().bookLibrary?.items || [];
    const records = new Map((app.getState().bookJournalV1?.entries || []).map(row => [String(row.bookId),row]));
    const key = value => String(value || "").trim().normalize("NFKC").toLowerCase();
    const tagsFor = id => (window.LifeRPGBookJournal?.allTags?.(records.get(String(id))) || []).map(key).filter(Boolean);
    const tags = new Set(tagsFor(book.id));
    const shared = new Set();
    let author = false, series = false, positive = false;
    for (const other of books) {
      if (other.id === book.id) continue;
      if (other.status === "dnf" && other.dnfFeedback) {
        const feedback = other.dnfFeedback;
        for (const tag of Array.isArray(feedback.tags) ? feedback.tags : []) if (tags.has(key(tag))) shared.add(key(tag));
        const sameAuthor = key(book.author) && key(book.author) === key(other.author);
        if (feedback.reason === "style" && sameAuthor) author = true;
        if (feedback.reason === "series" && sameAuthor && key(book.series) && key(book.series) === key(other.series)) series = true;
      }
      if (other.status === "finished" && Number(window.LifeRPGBookJournal?.summary?.(records.get(String(other.id)),other)?.overall || 0) >= 4 && tagsFor(other.id).some(tag => tags.has(tag))) positive = true;
    }
    const penalty = Math.min(3.5, shared.size * 1.2 + (author ? 1.5 : 0) + (series ? 2 : 0));
    const reasons = [];
    if (positive) reasons.push("Shares saved tags with a highly rated finished book.");
    if (penalty) reasons.push("Ranked lower due to your explicit DNF feedback (" + [shared.size ? [...shared].join(", ") : "", author ? "writing style" : "", series ? "series" : ""].filter(Boolean).join("; ") + ").");
    return {score:(positive ? 0.8 : 0)-penalty, reason:reasons.join(" ")};
  }

  function seriesRecommendation(item,checkIn={}) {
    if (!item || item.archivedAt || item.status==="dropped" || item.motivation==="low") return null;
    const api=window.LifeRPGSeries, kind=checkIn.intent?.detail?.watching?.kind;
    const rewatch=item.watchCycles?.some(c=>c.id===item.activeCycleId&&c.kind==="rewatch");
    const familiar=item.comfort || item.status==="completed" || rewatch || api?.getLogs?.().some(l=>l.seriesId===item.id&&!l.undone);
    const budget=TIME_BUDGET[checkIn.time]??30;
    if(kind==="background" || kind==="comfort" || (kind==="rewatch" && item.rewatchTracking===false)){
      if(kind==="background" ? !item.backgroundSuitable : !familiar || (kind==="comfort" && !item.comfort))return null;
      return {mode:kind==="background"?"background":"comfort",episodeId:null,cycleId:null,minutes:Math.min(20,budget)};
    }
    if(kind==="rewatch" && (!rewatch || !api?.nextEpisode(item))){
      if(!familiar)return null;
      const first=item.seasons?.filter(s=>!s.special).flatMap(s=>s.episodes.filter(e=>!e.special))[0];
      return first?{mode:"rewatch-start",episodeId:first.id,cycleId:null,minutes:first.minutes||0}:null;
    }
    if(!["want","watching","paused"].includes(item.status))return null;
    if(kind==="rewatch"&&!rewatch)return null;
    const episode=api?.nextEpisode(item);
    return episode?{mode:"episode",episodeId:episode.id,cycleId:item.activeCycleId,minutes:episode.minutes||0}:null;
  }
  function eligibleSeries(checkIn) {
    const api=window.LifeRPGSeries;
    return (api?.getItems?.() || api?.eligibleItems?.() || []).filter(item=>seriesRecommendation(item,checkIn));
  }
  function scoreSeries(item, slot, checkIn) {
    if (slot === "focus") return -100;
    return 3.6 + (item.status === "watching" ? 0.8 : item.status === "paused" ? -0.5 : 0) + (item.motivation === "high" ? 1.5 : 0) + (item.priority === "favorite" ? 0.5 : 0) +
      (item.comfort && (checkIn.gentle || ["low", "fumes"].includes(checkIn.energy) || checkIn.stress === "high") ? 1 : 0);
  }

  function eligibleGames() {
    const items = app.getState().gameLibrary?.items;
    return Array.isArray(items) ? items.filter(isEligibleGame) : [];
  }

  function eligibleActiveGames() {
    return eligibleGames().filter(game => ["playing", "endless"].includes(game.status));
  }

  function ensureGameContinuityV314dz5() {
    const planner = app.getState().dailyPlanner;
    if (!planner?.migrations || planner.migrations.gameMotivationContinuityV314dz5) return false;
    planner.migrations.gameMotivationContinuityV314dz5 = true;
    // A DZ4 plan may have been generated before the user raised a game's motivation.
    // Promote one explicit Playing + Very high preference only into an untouched,
    // unfinished leisure slot; never rewrite completed or manually swapped choices.
    promoteTopVeryHighActiveGame({ persistChange: false });
    return true;
  }

  function promoteTopVeryHighActiveGame({ persistChange = false } = {}) {
    const planner = app.getState().dailyPlanner;
    const day = planner?.days?.[todayKey()];
    if (!day?.checkIn || day.batchReward?.eventId || !Array.isArray(day.picks)) return false;

    const games = eligibleActiveGames()
      .filter(game => game.motivation === "very_high")
      .filter(game => !isSuggestionSnoozed(sourceKey("game", game.id)))
      .filter(game => !Object.values(day.rerollHistory || {}).some(keys => Array.isArray(keys) && keys.includes(sourceKey("game", game.id))))
      .sort((a, b) => scoreGame(b, "joy", day.checkIn) - scoreGame(a, "joy", day.checkIn));
    const game = games[0];
    // A high-motivation game can replace a leisure suggestion only if there is
    // no other game in the plan. Different games are one activity family.
    if (!game || day.picks.some(pick => pick.sourceType === "game")) return false;

    const target = ["joy", "gentle"]
      .map(slot => day.picks.find(pick => pick.slot === slot))
      .find(pick => pick && !pickCompletion(pick).done && Number(pick.rerolls || 0) === 0 && sourceAllowedForSlot("game", game, pick.slot, day.checkIn));
    if (!target) return false;

    const remaining=Math.max(0,(TIME_BUDGET[day.checkIn.time]??30)-day.picks.filter(p=>p!==target&&!pickCompletion(p).done).reduce((n,p)=>n+pickEstimatedMinutes(p,sourceItemForCandidate(p.sourceType||"quest",p.sourceId)),0));
    if(candidateMinutes("game",game,target.slot,day.checkIn)>Math.min(remaining,Number(day.checkIn.intent?.detail?.gaming?.minutes)||Infinity))return false;
    const replacement = makePickFromCandidate(target.slot, { sourceType: "game", item: game, score: scoreGame(game, target.slot, day.checkIn) }, day.checkIn, target);
    day.picks = day.picks.map(pick => pick === target ? replacement : pick);
    day.updatedAt = Date.now();
    if (persistChange) {
      persist("daily-game-very-high-continuity");
      app.showToast?.(`${game.title} moved into today's plan · Playing + Very high keeps momentum instead of forcing rotation.`);
    }
    return true;
  }

  function chooseSourceCandidate(slot, checkIn, quests, adventures, books, games, kotoba, japaneseMedia, used, excluded, previous = null, usedTypes = [], usedRealms = [], usedGroups = [], remaining = TIME_BUDGET[checkIn.time] ?? 30) {
    const currentKey = previous ? sourceKey(previous.sourceType || "quest", previous.sourceId) : "";
    const seed = `${todayKey()}|${slot}|${Object.values(checkIn).join("|")}|${[...excluded].join(",")}`;
    // On low-capacity days joy is allowed to mean a book, game or small hobby, not
    // yet another regulation exercise. If none are available, Recovery remains valid.
    const lowBattery = checkIn.gentle || ["fumes", "low"].includes(checkIn.energy) || healthRecoveryNeed(checkIn) >= 1.5;

    const buildPool = relaxed => {
      const candidates = [];
      const allowed = (type, item) => {
        const key = sourceKey(type, item.id);
        if (used.has(key) || isSuggestionSnoozed(key)) return false;
        if (excluded.has(key) || excluded.has(item.id)) return false;
        if (!relaxed && key === currentKey) return false;
        return true;
      };
      const push = (sourceType, item, baseScore) => {
        if (!allowed(sourceType, item) || !sourceAllowedForSlot(sourceType, item, slot, checkIn)) return;
        const group = plannerGroup(sourceType, item);
        if (group && usedGroups.includes(group)) return; // never duplicate a recovery/activity family within a pick set
        const minutes = candidateMinutes(sourceType,item,slot,checkIn);
        if (!(minutes>0) || minutes > remaining || (remaining <= 0)) return;
        if(sourceType==="game" && Number(checkIn.intent?.detail?.gaming?.minutes)>0 && minutes>Number(checkIn.intent.detail.gaming.minutes))return;
        const key = sourceKey(sourceType, item.id);
        const memory = plannerMemoryAdjustment(key, sourceType, sourceRealm(sourceType, item), slot, item, checkIn);
        const diversity = diversityAdjustment(sourceType, sourceRealm(sourceType, item), usedTypes, usedRealms, slot);
        candidates.push({
          sourceType,
          item,
          score: baseScore + intentScore(sourceType,item,checkIn) + memory + diversity + contextAdjustment(sourceType,item,slot,checkIn,minutes) + momentAdjustment(sourceType, item, slot) + seededJitter(`${seed}|${sourceType}|${item.id}`)
        });
      };

      quests.forEach(quest => push("quest", quest, scoreQuest(quest, slot, checkIn)));
      adventures.forEach(item => {
        const craft=(app.getQuestCatalog?.()||[]).find(q=>q.systemRole==="craft-session");
        const preference=item.kind==="skill"&&item.realm==="Hobbies"&&craft ? questPreference(craft.id) : "normal";
        push("adventure", item, scoreAdventure(item, slot, checkIn)+(preference==="love"?5:0));
      });
      books.forEach(book => push("book", book, scoreBook(book, slot, checkIn)));
      games.forEach(game => push("game", game, scoreGame(game, slot, checkIn)));
      eligibleSeries(checkIn).forEach(item => push("series", item, scoreSeries(item, slot, checkIn)));
      kotoba.forEach(item => push("kotoba", item, scoreKotoba(item, slot, checkIn)));
      japaneseMedia.forEach(item => push("japanese-media", item, scoreJapaneseMedia(item, slot, checkIn)));
      (window.LifeRPGHoliday?.eligibleForDaily?.() || []).forEach(item => push("holiday", item, window.LifeRPGHoliday.scoreForDaily(item, slot, checkIn)));
      (window.LifeRPGTodoist?.eligibleForDaily?.() || []).forEach(item => push("todoist", item, window.LifeRPGTodoist.scoreForDaily(item, slot, checkIn)));
      // Exclude duplicate Recovery care ONLY while a genuinely eligible leisure
      // alternative survives the current reroll/exclusion set. Otherwise a small
      // calming exercise remains a legitimate fallback.
      const hasRealLeisure = slot === "joy" && lowBattery && candidates.some(c =>
        (c.sourceType === "series") ||
        (c.sourceType === "book" && (c.item.role || "fun") === "fun") ||
        (c.sourceType === "game" && ["fun", "social"].includes(c.item.role || "fun")) ||
        (c.sourceType === "quest" && c.item.realm === "Hobbies"));
      return hasRealLeisure ? candidates.filter(c => !(c.sourceType === "quest" && c.item.realm === "Recovery")) : candidates;
    };

    let pool = buildPool(0);
    if (!pool.length) pool = buildPool(1);

    const best = pool.sort((a, b) => b.score - a.score)[0] || null;
    if (!best) return null;

    // V0.30.3 deliberately leaves slots empty instead of filling the dashboard with
    // something merely because it is the least-bad candidate.
    const floor = slot === "focus" ? 1.25 : slot === "joy" ? 1.15 : 1.35;
    return best.score >= floor ? best : null;
  }

  function holidayToday() {
    return Boolean(window.LifeRPGWeekV2?.isHoliday?.(todayKey()));
  }

  function candidateMinutes(type,item,slot,checkIn) {
    if (type === "book") {
      const goal=bookGoal(item,slot,checkIn);
      return bookGoalMinutes(goal);
    }
    if (type === "game") return gameGoal(item,slot,checkIn).minutesEstimate || 0;
    if (type === "series") return seriesRecommendation(item,checkIn)?.minutes || 0;
    if (type === "adventure") return adventureGoal(item,slot,checkIn).minutes;
    if (type === "quest") {
      const context=concreteQuestContext(item,checkIn);
      if (context?.minutes) return context.minutes;
      if (isTimedQuest(item)) return suggestedUnits(item,slot,checkIn);
    }
    return sourceEstimatedMinutes(type,item);
  }

  function contextAdjustment(type,item,slot,checkIn,minutes) {
    const realm=sourceRealm(type,item);
    let score=0;
    if (holidayToday()) {
      if (realm==="Work") score-=4.5;
      if (["Hobbies","Recovery"].includes(realm)) score+=1.2;
    }
    if (["low","fumes"].includes(checkIn.energy) || checkIn.gentle) {
      if (sourceEffortLabel(type,item).toLowerCase().startsWith("high")) score-=4;
      if (["Hobbies","Recovery"].includes(realm) && minutes<=20) score+=1.5;
    }
    if (["rough","meh"].includes(checkIn.mood) && (item.comfort || realm==="Recovery")) score+=1.5;
    if (type==="book" && item.status==="reading" && ["fun","growth"].includes(item.role||"fun")) score+=1;
    if (type==="series" && item.status==="watching") score+=1.4;
    return score;
  }

  function sourceAllowedForSlot(type, item, slot, checkIn = todayRecord()?.checkIn || {}) {
    const role = SLOTS[slot]?.role || slot;
    const realm = sourceRealm(type,item);
    if(intentExclusion(type,item,checkIn))return false;
    if ((checkIn.gentle || checkIn.energy==="fumes") && sourceEffortLabel(type,item).toLowerCase().startsWith("high")) return false;
    if (realm==="Work" && (normalizedHealth(checkIn).dayCleared || ((holidayToday() || checkIn.gentle) && ["low","fumes"].includes(checkIn.energy)))) return false;
    if (type === "holiday") return window.LifeRPGHoliday?.scoreForDaily?.(item, slot, checkIn) > -100;
    if (type === "todoist") return window.LifeRPGTodoist?.scoreForDaily?.(item, slot, checkIn) > -100;
    if (type === "series") return slot !== "focus" && (slot !== "gentle" || item.status === "want" || item.comfort || item.recovery || Boolean(checkIn.intent?.detail?.watching?.kind));
    if (type === "quest") {
      const allowed = Array.isArray(item?.plannerRoles) ? item.plannerRoles : [];
      return !allowed.length || allowed.includes(role);
    }
    if (type === "adventure") {
      const craft=(app.getQuestCatalog?.()||[]).find(q=>q.systemRole==="craft-session");
      if (craft && item.kind==="skill" && item.realm==="Hobbies" && (["never","pause"].includes(questPreference(craft.id)) || (app.getState().habits?.items||[]).some(h=>h.active!==false&&h.linkedQuestId===craft.id))) return false;
      if (!String(item?.nextAction || "").trim()) return false;
      if (slot === "gentle") return item.energy === "low" || Number(item.sessionMinutes || 30) <= 20;
      return true;
    }
    if (type === "book") {
      const bookRole = item?.role || "fun";
      if (slot === "focus") return ["knowledge", "growth", "japanese", "work"].includes(bookRole);
      if (slot === "joy") return ["fun", "growth", "japanese"].includes(bookRole) || (bookRole==="knowledge" && checkIn.intent?.detail?.reading?.purpose==="knowledge");
      return bookRole !== "work";
    }
    if (type === "game") {
      const backlog = item?.status === "backlog";
      const gameRole = item?.role || "fun";
      if (slot === "focus") return !backlog && item.status !== "paused" && ["japanese", "challenge"].includes(gameRole);
      if (slot === "gentle") return backlog || ["fun", "social"].includes(gameRole) || gameEstimatedMinutes(item || {}, gameSessionAmount(item || {})) <= 30;
      return true;
    }
    if (type === "kotoba") {
      if (item?.kind === "reviews") return slot !== "joy";
      return slot !== "gentle" || Number(item?.minutes || 15) <= 20;
    }
    if (type === "japanese-media") {
      const modes = Array.isArray(item?.practiceModes) ? item.practiceModes : [];
      if (slot === "focus") return modes.includes("mining") || modes.includes("listening");
      if (slot === "joy") return modes.includes("listening") || modes.includes("mining");
      return modes.includes("listening");
    }
    return true;
  }

  function sourceRealm(type, item) {
    if (type === "series") return item?.recovery ? "Recovery" : "Hobbies";
    if (type === "book") return bookRoleMeta(item?.role).realm;
    if (type === "game") return gameRoleMeta(item?.role).realm;
    if (type === "kotoba" || type === "japanese-media") return "Japanese";
    if (type === "todoist") return window.LifeRPGTodoist?.groupForTask?.(item) === "school" ? "Work" : window.LifeRPGTodoist?.groupForTask?.(item) === "joy" ? "Hobbies" : "Home";
    if (type === "holiday") return item?.group === "school" ? "Work" : item?.group === "joy" ? "Hobbies" : item?.group === "recovery" ? "Recovery" : "Home";
    return String(item?.realm || (type === "adventure" ? "Hobbies" : ""));
  }

  function plannerGroup(type, item) {
    // Prevent Focus/Joy/Gentle from independently selecting multiple game sessions.
    // All game-library items share one activity family; quest metadata may also
    // opt into it with plannerGroup/activityFamily = "library-game-session".
    if (type === "game") return "library-game-session";
    if(type==="book")return "library-reading-session";
    if(type==="quest" && looksLikeGenericReadingQuest(item))return "library-reading-session";
    if(type==="quest" && looksLikeGenericGamingQuest(item))return "library-game-session";
    if (type !== "quest") return "";
    const explicit = String(item?.activityFamily || item?.plannerGroup || "").trim();
    if (explicit) return explicit;
    const role = String(item?.systemRole || "").toLowerCase();
    const label = String(item?.name || "").toLowerCase();
    // Existing custom quests have no metadata yet. Infer ONLY clear duplicate families;
    // do not silently rewrite their original quest definitions or rewards.
    if (/recovery-(meditation|body-scan|breathing|lie-down|grounding)/.test(role) ||
        /meditation|body[ -]?scan|breathing|grounding|atemübung|meditieren|lie down|guided relaxation/.test(label)) return "calming-practice";
    if (/recovery-(stretch|yoga)|mobility-break|gentle-walk/.test(role) ||
        /stretch|mobility|gentle yoga|dehnen/.test(label)) return "movement-reset";
    return "";
  }

  function diversityAdjustment(type, realm, usedTypes, usedRealms, slot) {
    const sameType = usedTypes.filter(value => value === type).length;
    const sameRealm = realm ? usedRealms.filter(value => value === realm).length : 0;
    let penalty = sameType * 0.95 + sameRealm * 0.55;
    if (slot === "joy" && ["book", "game", "series", "adventure"].includes(type)) penalty *= 0.72;
    if (slot === "gentle" && realm === "Recovery") penalty *= 0.9;
    return -penalty;
  }

  function plannerMemoryAdjustment(key, sourceType, realm, slot, item = null, checkIn = {}) {
    const stats = recentPickStats(key, sourceType, realm);
    let recencyPenalty = 0;
    if (stats.daysSinceItem === 1) recencyPenalty = 4.5;
    else if (stats.daysSinceItem === 2) recencyPenalty = 2.8;
    else if (stats.daysSinceItem === 3) recencyPenalty = 1.05;
    else if (stats.daysSinceItem <= 7) recencyPenalty = 0.5;

    let itemFrequencyPenalty = stats.itemCount7 > 1 ? Math.min(1.8, (stats.itemCount7 - 1) * 0.6) : 0;
    let typePenalty = stats.typeCount3 >= 2 ? Math.min(1.25, (stats.typeCount3 - 1) * 0.45) : 0;
    let realmPenalty = realm && stats.realmCount3 >= 2 ? Math.min(0.9, (stats.realmCount3 - 1) * 0.32) : 0;

    // V0.31.4dz5: games are not chores in a rotation. A game explicitly marked
    // Playing + Very high should be allowed to carry momentum across consecutive
    // days. Lower-interest games still benefit from the normal rotation pressure.
    if (sourceType === "game") {
      const profile = gameContinuityProfile(item);
      recencyPenalty *= profile.itemRecencyFactor;
      itemFrequencyPenalty *= profile.itemFrequencyFactor;
      typePenalty *= profile.typeFactor;
      realmPenalty *= profile.realmFactor;
    }

    // Books in progress and active favorite shows deserve continuity, just like games.
    if ((sourceType==="book" && item?.status==="reading") || (sourceType==="series" && item?.status==="watching")) {
      const favorite=item?.priority==="favorite" || ["high","very_high"].includes(item?.motivation) || item?.continueSeries;
      recencyPenalty *= favorite?0.12:0.45;
      itemFrequencyPenalty *= favorite?0.2:0.6;
      typePenalty *= 0.6;
      realmPenalty *= 0.6;
    }
    let score = -(recencyPenalty + itemFrequencyPenalty + typePenalty + realmPenalty);
    if(sourceType==="quest" && questPreference(item?.id)==="love") score+=5;

    // Explicit Not Today / Swap feedback remains meaningful even for a favorite.
    // Motivation softens automatic rotation only; it never cancels an explicit user signal.
    const memory = plannerState().rerollMemory?.[key];
    if (memory) {
      const days = daysSinceDateKey(memory.lastDate);
      const recency = days <= 1 ? 1 : days <= 3 ? 0.8 : days <= 7 ? 0.55 : days <= 14 ? 0.3 : 0.12;
      score -= Math.min(3.5, Number(memory.count || 0) * 0.8) * recency;
      if (Number(memory.slots?.[slot] || 0) > 1 && days <= 7) score -= 0.45;
      if (memory.reason==="effort" && days<=7 && (checkIn.gentle || ["low","fumes"].includes(checkIn.energy))) score-=2.2;
      if (memory.reason==="mood" && days<=7 && checkIn.mood && checkIn.mood===memory.mood) score-=2;
    }
    return score;
  }

  function gameContinuityProfile(game = {}) {
    const active = ["playing", "endless"].includes(game?.status);
    const motivation = String(game?.motivation || "medium");
    if (!active) {
      return ({
        very_high: { itemRecencyFactor: 0.35, itemFrequencyFactor: 0.5, typeFactor: 0.75, realmFactor: 0.8 },
        high: { itemRecencyFactor: 0.65, itemFrequencyFactor: 0.75, typeFactor: 0.85, realmFactor: 0.9 },
        medium: { itemRecencyFactor: 1, itemFrequencyFactor: 1, typeFactor: 1, realmFactor: 1 },
        low: { itemRecencyFactor: 1.15, itemFrequencyFactor: 1.1, typeFactor: 1.05, realmFactor: 1.05 },
        someday: { itemRecencyFactor: 1.35, itemFrequencyFactor: 1.25, typeFactor: 1.1, realmFactor: 1.1 }
      })[motivation] || { itemRecencyFactor: 1, itemFrequencyFactor: 1, typeFactor: 1, realmFactor: 1 };
    }
    return ({
      very_high: { itemRecencyFactor: 0.05, itemFrequencyFactor: 0.18, typeFactor: 0.35, realmFactor: 0.4 },
      high: { itemRecencyFactor: 0.25, itemFrequencyFactor: 0.45, typeFactor: 0.6, realmFactor: 0.65 },
      medium: { itemRecencyFactor: 0.75, itemFrequencyFactor: 0.85, typeFactor: 0.9, realmFactor: 0.9 },
      low: { itemRecencyFactor: 1.15, itemFrequencyFactor: 1.1, typeFactor: 1, realmFactor: 1 },
      someday: { itemRecencyFactor: 1.4, itemFrequencyFactor: 1.3, typeFactor: 1.1, realmFactor: 1.1 }
    })[motivation] || { itemRecencyFactor: 0.75, itemFrequencyFactor: 0.85, typeFactor: 0.9, realmFactor: 0.9 };
  }

  function isSuggestionSnoozed(key) {
    const until = Number(plannerState().rerollMemory?.[key]?.snoozeUntil || 0);
    return until > Date.now();
  }

  function recentPickStats(key, sourceType, realm) {
    const days = plannerState().days || {};
    const today = todayKey();
    let daysSinceItem = 999;
    let itemCount7 = 0;
    let typeCount3 = 0;
    let realmCount3 = 0;

    Object.entries(days).forEach(([date, day]) => {
      if (date === today) return;
      const age = daysBetweenDateKeys(date, today);
      if (age < 1 || age > 14) return;
      const historical = Array.isArray(day?.batchHistory) ? day.batchHistory.flatMap(batch => batch?.picks || []) : [];
      [...historical, ...(day?.picks || [])].forEach(pick => {
        const pickKey = sourceKey(pick.sourceType || "quest", pick.sourceId);
        if (pickKey === key) {
          daysSinceItem = Math.min(daysSinceItem, age);
          if (age <= 7) itemCount7 += 1;
        }
        if (age <= 3 && (pick.sourceType || "quest") === sourceType) typeCount3 += 1;
        if (age <= 3 && realm && pickRealm(pick) === realm) realmCount3 += 1;
      });
    });

    return { daysSinceItem, itemCount7, typeCount3, realmCount3 };
  }

  function pickRealm(pick) {
    if (!pick?.sourceId) return "";
    const type = pick.sourceType || "quest";
    if (type === "series") return sourceRealm(type, window.LifeRPGSeries?.find?.(pick.sourceId));
    if (type === "book") return sourceRealm(type, findBook(pick.sourceId));
    if (type === "game") return sourceRealm(type, findGame(pick.sourceId));
    if (type === "adventure") return sourceRealm(type, findAdventure(pick.sourceId));
    if (type === "kotoba" || type === "japanese-media") return "Japanese";
    if (type === "todoist") return sourceRealm(type, window.LifeRPGTodoist?.getTask?.(pick.sourceId));
    if (type === "holiday") return window.LifeRPGHoliday?.goalById?.(pick.sourceId)?.group === "joy" ? "Hobbies" : window.LifeRPGHoliday?.goalById?.(pick.sourceId)?.group === "school" ? "Work" : "Home";
    return sourceRealm(type, findQuest(pick.sourceId));
  }

  function makePickFromCandidate(slot,candidate,checkIn,previous=null) {
    if (previous && sourceKey(previous.sourceType||"quest",previous.sourceId)===sourceKey(candidate.sourceType,candidate.item.id)) {
      if (candidate.sourceType === "adventure") {
        if ((previous.roadmapStepId || previous.nextActionId || null) === adventureActionId(candidate.item) && previous.adventureGoal?.label === adventureGoal(candidate.item,slot,checkIn).label) return previous;
      } else if (candidate.sourceType === "series") {
        const rec=seriesRecommendation(candidate.item,checkIn);
        if (rec && (previous.seriesMode||"episode")===rec.mode && previous.seriesEpisodeId===rec.episodeId && previous.seriesCycleId===rec.cycleId && previous.seriesMinutes===rec.minutes) return previous;
      } else if (pickEstimatedMinutes(previous,candidate.item)<=candidateMinutes(candidate.sourceType,candidate.item,slot,checkIn) &&
        (candidate.sourceType!=="quest" || JSON.stringify(previous.questContext||null)===JSON.stringify(concreteQuestContext(candidate.item,checkIn))) &&
        (candidate.sourceType!=="book" || JSON.stringify(previous.bookGoal||null)===JSON.stringify(bookGoal(candidate.item,slot,checkIn))) &&
        (candidate.sourceType!=="game" || JSON.stringify(previous.gameGoal||null)===JSON.stringify(gameGoal(candidate.item,slot,checkIn)))) {
        const reason=intentReason(candidate.sourceType,candidate.item,checkIn,candidateMinutes(candidate.sourceType,candidate.item,slot,checkIn));
        return reason?{...previous,reason}:previous;
      }
      previous = {...previous, pickedAt:Date.now()};
    }
    const pick=makeRawPick(slot,candidate,checkIn,previous);
    const contextualReason=intentReason(candidate.sourceType,candidate.item,checkIn,candidateMinutes(candidate.sourceType,candidate.item,slot,checkIn));
    if(contextualReason)pick.reason=contextualReason;
    if(holidayToday() && sourceRealm(candidate.sourceType,candidate.item)==="Work") pick.reason="School is on holiday. This is optional work, not scheduled duty. "+pick.reason;
    pick.individualBonus=true;
    pick.bonusIdentity=bonusIdentity(pick,candidate.item);
    if (candidate.sourceType==="adventure") {
      const step=candidate.item.roadmapManaged!==false && (candidate.item.roadmap||[]).find(step=>step.status==="pending");
      if (step) pick.roadmapStepId=step.id;
      else if (candidate.item.nextActionId) pick.nextActionId=candidate.item.nextActionId;
    }
    return pick;
  }

  function makeRawPick(slot, candidate, checkIn, previous = null) {
    if (candidate.sourceType === "series") {
      const item = candidate.item, rec = seriesRecommendation(item,checkIn);
      return {slot,sourceType:"series",sourceId:item.id,seriesEpisodeId:rec.episodeId,seriesCycleId:rec.cycleId,
        seriesMode:rec.mode,seriesMinutes:rec.minutes,reason:item.comfort?"A familiar world, if it would feel good today.":item.status==="want"?"Try one episode, only if it sounds good today.":item.status==="paused"?"An optional return to a paused series.":"One episode of a series you want to return to.",
        pickedAt:Date.now(),rerolls:Number(previous?.rerolls || 0)};
    }
    if (candidate.sourceType === "todoist") return {slot,sourceType:"todoist",sourceId:candidate.item.id,reason:"Eine konkrete fällige Todoist-Aufgabe – ohne den Freizeit-Slot zu verdrängen.",rerolls:Number(previous?.rerolls||0),pickedAt:Date.now()};
    if (candidate.sourceType === "holiday") return {
      slot, sourceType: "holiday", sourceId: candidate.item.id,
      reason: "A concrete, currently available step from your Life Chapter — without replacing time for recovery and hobbies.",
      rerolls: Number(previous?.rerolls || 0), pickedAt: Date.now()
    };
    if (candidate.sourceType === "kotoba") {
      return {
        slot, sourceType: "kotoba", sourceId: candidate.item.id, kotobaKind: candidate.item.kind, title: candidate.item.title,
        minutes: Number(candidate.item.minutes || 15), due: Number(candidate.item.due || 0), amount: Number(candidate.item.amount || 1),
        reason: reasonForKotoba(candidate.item, slot, checkIn), rerolls: Number(previous?.rerolls || 0),
        pickedAt: previous?.sourceType === "kotoba" && previous?.sourceId === candidate.item.id ? Number(previous.pickedAt || Date.now()) : Date.now()
      };
    }
    if (candidate.sourceType === "japanese-media") {
      const mode = window.LifeRPGJapanesePractice?.suggestedMode?.(candidate.item, slot) || (candidate.item.practiceModes?.includes("mining") && slot === "focus" ? "mining" : "listening");
      const minutes = Number(window.LifeRPGJapanesePractice?.recommendedMinutes?.(candidate.item, mode, slot) || (slot === "gentle" ? 10 : 15));
      return {
        slot, sourceType: "japanese-media", sourceId: candidate.item.id, japaneseMode: mode, japaneseMinutes: minutes,
        reason: reasonForJapaneseMedia(candidate.item, mode, slot, checkIn), rerolls: Number(previous?.rerolls || 0),
        pickedAt: previous?.sourceType === "japanese-media" && previous?.sourceId === candidate.item.id ? Number(previous.pickedAt || Date.now()) : Date.now()
      };
    }
    if (candidate.sourceType === "game") {
      return {
        slot,
        sourceType: "game",
        sourceId: candidate.item.id,
        gameGoal: gameGoal(candidate.item, slot, checkIn),
        reason: reasonForGame(candidate.item, slot, checkIn),
        rerolls: Number(previous?.rerolls || 0),
        pickedAt: previous?.sourceType === "game" && previous?.sourceId === candidate.item.id ? Number(previous.pickedAt || Date.now()) : Date.now()
      };
    }
    if (candidate.sourceType === "book") {
      return {
        slot,
        sourceType: "book",
        sourceId: candidate.item.id,
        bookGoal: bookGoal(candidate.item, slot, checkIn),
        reason: [reasonForBook(candidate.item, slot, checkIn), bookTasteSignal(candidate.item).reason].filter(Boolean).join(" "),
        rerolls: Number(previous?.rerolls || 0),
        pickedAt: previous?.sourceType === "book" && previous?.sourceId === candidate.item.id ? Number(previous.pickedAt || Date.now()) : Date.now()
      };
    }
    if (candidate.sourceType === "adventure") {
      return {
        slot,
        sourceType: "adventure",
        sourceId: candidate.item.id,
        adventureGoal: adventureGoal(candidate.item, slot, checkIn),
        reason: reasonForAdventure(candidate.item, slot, checkIn),
        rerolls: Number(previous?.rerolls || 0),
        pickedAt: previous?.sourceType === "adventure" && previous?.sourceId === candidate.item.id ? Number(previous.pickedAt || Date.now()) : Date.now()
      };
    }
    return makePick(slot, candidate.item, checkIn, previous);
  }

  function makePick(slot, quest, checkIn, previous = null) {
    return {
      slot,
      sourceType: "quest",
      sourceId: quest.id,
      questContext: concreteQuestContext(quest,checkIn),
      suggestedUnits: concreteQuestContext(quest,checkIn)?.units || suggestedUnits(quest, slot, checkIn),
      reason: reasonFor(quest, slot, checkIn),
      rerolls: Number(previous?.rerolls || 0),
      pickedAt: previous?.sourceType === "quest" && previous?.sourceId === quest.id ? Number(previous.pickedAt || Date.now()) : Date.now()
    };
  }

  function scoreQuest(quest, slot, checkIn) {
    const realm = String(quest.realm || "");
    const priority = questPriority(quest);
    const capacity = effectiveCapacity(checkIn);
    const demand = questDemand(quest);
    const duration = estimatedMinutes(quest);
    const timeBudget = TIME_BUDGET[checkIn.time] || 30;
    const logs = questLogs(quest.id);
    const daysSince = daysSinceLast(logs);
    const doneToday = todayQuestUnits(quest.id) > 0;

    if (normalizedHealth(checkIn).dayCleared && realm === "Work") return -1000;
    let score = 0;
    score += matchDemand(capacity, demand) * 2.2;
    score += adaptiveQuestFitAdjustment(quest, slot, checkIn, duration);
    if (duration) score += duration <= timeBudget ? 1.5 : -Math.min(4, (duration - timeBudget) / 20);
    score += Math.min(1.6, Math.max(0, daysSince - 2) * 0.09);
    if (doneToday) score -= 5;
    if (wasDoneYesterday(quest.id)) score -= 1.15;
    score -= cooldownPenalty(quest, logs);
    if (looksLikeGenericReadingQuest(quest) && hasSpecificReadingBookForRealm(realm)) score -= 3.4;
    if (looksLikeGenericGamingQuest(quest) && eligibleGames().length) score -= 3.2;

    if (slot === "focus") {
      score += PRIORITY_SCORE[priority] ?? 0.5;
      if (["Work", "Knowledge", "Japanese", "Home", "Health"].includes(realm)) score += 1.4;
      if (["Hobbies", "Recovery"].includes(realm)) score -= 0.4;
      if (checkIn.obligations === "help" && realm === "Work") score -= 1.6;
      if (checkIn.gentle && demand > 1.3) score -= 2.2;
    }

    if (slot === "joy") {
      if (realm === "Hobbies") score += 4;
      if (realm === "Recovery") score += 0.9;
      if (["high", "overload"].includes(checkIn.stress) && realm === "Recovery") score += 0.65;
      if (checkIn.energy === "fumes" && realm === "Recovery") score += 0.4;
      if (checkIn.energy === "fumes" && realm === "Health") score -= 0.6;
      if (priority === "Optional" || priority === "Bonus") score += 1.2;
      if (realm === "Work") score -= 4;
      if (realm === "Home") score -= 1;
    }

    const recoveryNeed = healthRecoveryNeed(checkIn);
    if (recoveryNeed > 0) {
      if (realm === "Recovery") score += recoveryNeed * (slot === "gentle" ? 1.2 : 0.35);
      if (isPassiveRecoveryQuest(quest)) score += recoveryNeed * 0.15;
      if (isMovementRecoveryQuest(quest) && recoveryNeed >= 2.5) score -= 3.2;
      if (realm === "Health" && !isPassiveRecoveryQuest(quest) && demand > 0.9) score -= recoveryNeed * 1.1;
      if (["Work", "Home"].includes(realm) && recoveryNeed >= 2.5) score -= 2.8;
    }

    if (slot === "gentle") {
      if (realm === "Recovery") score += 2.7;
      if (priority === "Low Energy") score += 3;
      if (realm === "Hobbies") score += 2.8;
      if (demand <= 0.9) score += 2;
      if (duration && duration <= 20) score += 1.4;
      if (realm === "Work") score -= 3;
      if (demand > 1.6) score -= 2.5;
    }

    return score;
  }

  function adaptiveCapacityBand(checkIn) {
    const capacity = effectiveCapacity(checkIn);
    if (checkIn.gentle || checkIn.energy === "fumes" || (checkIn.sleep === "bad" && capacity < 1.35)) return "very-low";
    if (capacity < 1.35) return "low";
    if (capacity < 2.3) return "medium";
    return "high";
  }

  function adaptiveQuestFitAdjustment(quest, slot, checkIn, duration = estimatedMinutes(quest)) {
    const band = adaptiveCapacityBand(checkIn);
    const effort = planningEffort(quest);
    const budget = TIME_BUDGET[checkIn.time] || 30;
    const minutes = Math.max(0, Number(duration || 0));
    let score = 0;

    if (band === "very-low") {
      score += effort === "low" ? 4.2 : effort === "medium" ? -2.4 : -10;
      if (minutes && minutes <= 10) score += 2.2;
      else if (minutes && minutes <= 20) score += 1;
      else if (minutes > 30) score -= 5.5;
      else if (minutes > 20) score -= 2;
    } else if (band === "low") {
      score += effort === "low" ? 2.8 : effort === "medium" ? 0.15 : -5.8;
      if (minutes && minutes <= 20) score += 1.5;
      if (minutes > 45) score -= 4.5;
      else if (minutes > 30) score -= 1.8;
    } else if (band === "medium") {
      score += effort === "medium" ? 1.35 : effort === "low" ? 0.45 : (slot === "focus" ? 0.15 : -0.9);
      if (minutes > 75) score -= 2.2;
    } else {
      score += effort === "high" ? (slot === "focus" ? 3.2 : 0.6) : effort === "medium" ? 1.1 : 0;
      if (slot === "focus" && minutes >= 25 && minutes <= Math.max(45, budget)) score += 1;
    }

    // Sleep and stated battery get their own veto/boost so a single optimistic
    // answer elsewhere cannot completely cancel a rough morning.
    if (checkIn.sleep === "bad" && effort === "high") score -= 2.2;
    if (checkIn.energy === "fumes" && effort !== "low") score -= 3.5;
    if (checkIn.energy === "lots" && slot === "focus" && effort === "high") score += 1.4;
    if (["help", "busy"].includes(checkIn.obligations) && effort === "high") score -= 1.7;

    if (minutes > budget) score -= Math.min(5, (minutes - budget) / 12);
    if (["none", "little"].includes(checkIn.time) && minutes > 30) score -= 2.5;
    return score;
  }

  function looksLikeGenericReadingQuest(quest) {
    const name = String(quest?.name || "").toLowerCase();
    const unit = String(quest?.unitLabel || "").toLowerCase();
    return /read|reading|book|buch|lesen/.test(name) && /page|seite|chapter|kapitel|min|minute/.test(unit);
  }

  function hasSpecificReadingBookForRealm(realm) {
    return eligibleBooks().some(book => bookRoleMeta(book.role).realm === realm);
  }

  function looksLikeGenericGamingQuest(quest) {
    const name = String(quest?.name || "").toLowerCase();
    const unit = String(quest?.unitLabel || "").toLowerCase();
    return /game|gaming|videogame|video game|spielen|zocken/.test(name) && /min|minute|hour|stunde|session|time|mal/.test(unit);
  }

  function scoreAdventure(item, slot, checkIn) {
    const capacity = effectiveCapacity(checkIn);
    const demand = adventureDemand(item);
    const duration = adventureGoal(item,slot,checkIn).minutes;
    const timeBudget = TIME_BUDGET[checkIn.time] || 30;
    const days = daysSinceTimestamp(item.lastTouchedAt || item.createdAt);
    const progress = item.progressMode === "percent" ? Number(item.progress || 0) : 0;
    const tags = new Set(item.reasonTags || []);
    if (normalizedHealth(checkIn).dayCleared && String(item.realm || "") === "Work") return -1000;
    let score = matchDemand(capacity, demand) * 2.2;

    score += duration <= timeBudget ? 1.8 : -Math.min(4.2, (duration - timeBudget) / 18);
    score += Math.min(2.2, Math.max(0, days - 3) * 0.12);
    if (!Number(item.sessions || 0)) score += 0.8;
    if (adventureTouchedToday(item.id)) score -= 5.2;
    if (progress >= 60) score += 0.55;
    if (progress >= 80) score += 0.75;
    if (tags.has("takes-space")) score += 0.55;
    if (tags.has("want-result")) score += 0.35;
    if (tags.has("deadline")) score += 0.65;

    if (slot === "focus") {
      if (tags.has("deadline")) score += 3.1;
      if (tags.has("takes-space")) score += 2.2;
      if (tags.has("want-result")) score += 1.45;
      if (["Home", "Knowledge", "Japanese", "Health"].includes(item.realm)) score += 1.15;
      if (item.energy === "high" && effectiveCapacity(checkIn) < 1.5) score -= 3.2;
      if (checkIn.gentle && item.energy !== "low") score -= 1.5;
      if (!String(item.nextAction || "").trim()) score -= 1.35;
      if (tags.has("fun") && !tags.has("deadline") && !tags.has("takes-space") && !tags.has("want-result")) score -= 1.0;
    }

    if (slot === "joy") {
      score += 4.8;
      if (["Hobbies", "Recovery"].includes(item.realm)) score += 0.8;
      if (tags.has("fun")) score += 0.75;
      if (item.energy === "high" && effectiveCapacity(checkIn) < 1.4) score -= 2.2;
    }

    if (slot === "gentle") {
      if (item.energy === "low") score += 4.2;
      if (duration <= 20) score += 2.1;
      else if (duration <= 30) score += 0.9;
      if (item.energy === "high") score -= 4.5;
      if (checkIn.gentle && item.energy === "low") score += 1.4;
    }

    return score;
  }

  function scoreBook(book, slot, checkIn) {
    const role = book.role || "fun";
    const capacity = effectiveCapacity(checkIn);
    const demand = bookDemand(book);
    const goal = bookGoal(book, slot, checkIn);
    const duration = bookGoalMinutes(goal);
    const timeBudget = TIME_BUDGET[checkIn.time] || 30;
    const days = daysSinceTimestamp(book.lastReadAt || book.startedAt || book.createdAt);
    const progress = bookProgress(book) || 0;
    if (normalizedHealth(checkIn).dayCleared && role === "work") return -1000;
    let score = matchDemand(capacity, demand) * 2.1;

    score += duration <= timeBudget ? 1.7 : -Math.min(4, (duration - timeBudget) / 15);
    score += Math.min(3.1, Math.max(0, days - 3) * 0.14);
    if (bookTouchedToday(book.id)) score -= 6;
    if (progress >= 50) score += 0.55;
    if (progress >= 70) score += 0.75;
    if (progress >= 90) score += 1.0;
    if (book.continueSeries && book.series) score += 0.45;
    score += bookTasteSignal(book).score + (book.status === "reading" ? 1.25 : book.status === "paused" ? -1 : -0.5);

    if (slot === "focus") {
      if (["knowledge", "growth", "japanese", "work"].includes(role)) score += 4.1;
      if (role === "japanese") score += 0.65;
      if (role === "work") score += checkIn.obligations === "help" ? -1.6 : 0.5;
      if (role === "fun") score -= 3.4;
      if (checkIn.gentle && demand > 1.2) score -= 1.5;
    }

    if (slot === "joy") {
      if (role === "fun") score += 5.6 + Math.min(2, healthRecoveryNeed(checkIn) * 0.45) + ((checkIn.gentle || ["fumes", "low"].includes(checkIn.energy)) ? 3.5 : 0);
      if (role === "growth") score += 0.4;
      if (role === "work") score -= 4.5;
      if (role === "knowledge") score -= 1.1;
    }

    if (slot === "gentle") {
      if (role === "fun") score += 3.6 + Math.min(2, healthRecoveryNeed(checkIn) * 0.55);
      if (role === "growth") score += 1.1;
      if (book.source === "audio") score += 1.2;
      if (duration <= 20) score += 2;
      if (duration > 35) score -= 2;
      if (role === "work") score -= 3.2;
      if (checkIn.gentle) score += 0.8;
    }

    return score;
  }

  function gameLastPlayedAt(game = {}) {
    return Math.max(0, Number(game.lastPlayedAt || 0), Number(game.steamLastPlayedAt || 0));
  }

  function scoreGame(game, slot, checkIn) {
    const role = game.role || "fun";
    const backlog = game.status === "backlog";
    const capacity = effectiveCapacity(checkIn);
    const duration = gameGoal(game,slot,checkIn).minutesEstimate;
    const timeBudget = TIME_BUDGET[checkIn.time] || 30;
    const days = daysSinceTimestamp(gameLastPlayedAt(game) || game.createdAt);
    const openGoals = Array.isArray(game.goals) ? game.goals.filter(goal => !goal.done) : [];
    const progress = game.progressMode === "percent" ? Number(game.progress || 0) : null;
    let demand = backlog ? 1.15 : 0.75;
    if (role === "challenge") demand += 0.25;
    if (role === "japanese") demand += 0.2;
    if (duration >= 90) demand += 0.55;
    else if (duration >= 60) demand += 0.3;
    else if (duration <= 20) demand -= 0.18;

    let score = matchDemand(capacity, demand) * 2;
    const motivation = Number(window.LifeRPGGames?.motivationScore?.(game) ?? gameMotivationScore(game));
    score += motivation;
    score += gameRecentMomentumBoost(game);
    if (["playing", "endless"].includes(game.status)) score += 1.5;
    if (game.status === "paused") score -= 0.75;
    score += duration <= timeBudget ? 1.7 : -Math.min(3.8, (duration - timeBudget) / 20);
    score += Math.min(3.2, Math.max(0, days - 3) * 0.13);
    if (gameTouchedToday(game.id)) score -= 6;
    if (openGoals.length) score += Math.min(1.2, openGoals.length * 0.22);
    if (progress !== null && progress >= 65) score += 0.55;
    if (progress !== null && progress >= 85) score += 0.7;

    if (slot === "focus") {
      if (role === "japanese") score += 4.5;
      else if (role === "challenge") score += 0.8;
      else score -= 4.3;
      if (checkIn.gentle) score -= 1.4;
    }

    if (slot === "joy") {
      score += 5.1 + Math.min(1.8, healthRecoveryNeed(checkIn) * 0.5);
      if (role === "fun") score += 1 + ((checkIn.gentle || ["fumes", "low"].includes(checkIn.energy)) ? 3.5 : 0);
      if (role === "social") score += 0.8;
      if (role === "japanese") score += 0.4;
      if (openGoals.length) score += 0.5;
    }

    if (slot === "gentle") {
      if (duration <= 30) score += 3.1;
      else if (duration <= 45) score += 1.6;
      if (role === "fun") score += 2.4;
      if (role === "social") score += 1;
      if (role === "challenge") score -= 1.1;
      if (duration >= 90) score -= 2.8;
      if (checkIn.gentle && duration <= 30) score += 0.8;
    }

    if (backlog) {
      if (slot === "focus") score -= 12;
      if (slot === "joy") score += 1.4;
      if (slot === "gentle") score += 0.6;
      if (eligibleActiveGames().length) score -= 1.75;
      if (["low", "someday"].includes(game.motivation)) score -= 1.5;
      if (["none", "little"].includes(checkIn.time)) score -= 1.2;
    }

    return score;
  }

  function gameRecentMomentumBoost(game = {}) {
    if (!["playing", "endless"].includes(game?.status)) return 0;
    const days = daysSinceTimestamp(gameLastPlayedAt(game) || game.createdAt);
    const motivation = String(game?.motivation || "medium");
    if (motivation === "very_high") {
      if (days <= 1) return 3.4;
      if (days === 2) return 2.7;
      if (days === 3) return 2;
      if (days <= 7) return 0.8;
      return 0;
    }
    if (motivation === "high") {
      if (days <= 1) return 2.2;
      if (days === 2) return 1.6;
      if (days === 3) return 1;
      if (days <= 7) return 0.4;
      return 0;
    }
    if (motivation === "medium" && days <= 1) return 0.35;
    return 0;
  }

  function gameMotivationScore(game) {
    return ({ very_high: 5, high: 3, medium: 0.7, low: -2.5, someday: -6 })[game?.motivation] ?? 0.7;
  }

  function scoreKotoba(item, slot, checkIn) {
    const capacity = effectiveCapacity(checkIn);
    const duration = Number(item?.minutes || 15);
    const budget = TIME_BUDGET[checkIn.time] || 30;
    let score = 2.1 + matchDemand(capacity, item?.kind === "dungeon" ? 1.05 : 0.7) * 1.4;
    score += duration <= budget ? 1.8 : -1.8;
    if (slot === "focus") score += item?.kind === "reviews" ? 4.8 : 2.6;
    if (slot === "joy") score += item?.kind === "dungeon" ? 4.1 : 0.2;
    if (slot === "gentle") score += item?.kind === "reviews" ? 2.1 : 0.8;
    if (checkIn.gentle && item?.kind === "reviews") score += 1.2;
    return score;
  }

  function scoreJapaneseMedia(item, slot, checkIn) {
    const api = window.LifeRPGJapanesePractice;
    const motivation = Number(api?.motivationScore?.(item) ?? ({ very_high:5, high:3, medium:1, low:-1.5, someday:-4 })[item?.motivation] ?? 1);
    const difficulty = Number(api?.difficultyScore?.(item) ?? 0);
    const mode = api?.suggestedMode?.(item, slot) || (item?.practiceModes?.includes("mining") && slot === "focus" ? "mining" : "listening");
    let score = 1.3 + motivation + difficulty;
    if (slot === "focus") score += mode === "mining" ? 3.6 : 1.7;
    if (slot === "joy") score += mode === "listening" ? 3.2 : 1.2;
    if (slot === "gentle") score += mode === "listening" ? 2.5 : -0.7;
    if (checkIn.gentle && mode === "listening") score += 0.9;
    return score;
  }

  function gameTrackingMeta(game) {
    return window.LifeRPGGames?.trackingMeta?.(game) || { mode: "minutes", label: "Real-world minutes", singular: "minute", plural: "minutes" };
  }

  function gameSessionAmount(game) {
    return Math.max(0.25, Number(window.LifeRPGGames?.configuredSessionAmount?.(game) || game?.sessionAmount || game?.sessionMinutes || 30));
  }

  function gameAmountLabel(game, amount) {
    if (window.LifeRPGGames?.amountLabel) return window.LifeRPGGames.amountLabel(game, amount);
    const meta = gameTrackingMeta(game);
    return meta.mode === "minutes" ? formatDuration(amount) : `${formatNumber(amount)} ${Number(amount) === 1 ? meta.singular : meta.plural}`;
  }

  function gameEstimatedMinutes(game, amount) {
    return Math.max(5, Number(window.LifeRPGGames?.estimateMinutesForAmount?.(game, amount) || game?.sessionMinutes || 30));
  }

  function gamePlayButtonLabel(game, amount) {
    return window.LifeRPGGames?.playButtonLabel?.(game, amount) || `Log ${gameAmountLabel(game, amount)}`;
  }

  function safeGameGoalLabelForDisplay(game, goal = {}) {
    const raw = String(goal.label || "");
    const linked = Array.isArray(game?.goals) ? game.goals.find(item => item.id === goal.goalId) : null;
    if (!linked || linked.source !== "steam") return raw;
    const safe = window.LifeRPGGames?.safeGoalLabel?.(linked) || linked.text || "Steam achievement";
    if (!linked.text || safe === linked.text) return raw;
    return raw.split(linked.text).join(safe);
  }

  function gameGoal(game, slot, checkIn) {
    const requested=Number(checkIn.intent?.detail?.gaming?.minutes);
    const budget = Math.min(TIME_BUDGET[checkIn.time] || 30, requested>0?requested:Infinity);
    const onboarding=game.status==="backlog"?15:0;
    const playBudget=Math.max(0,budget-onboarding);
    const capacity = effectiveCapacity(checkIn);
    const gentle = slot === "gentle" || checkIn.gentle || capacity < 1;
    const meta = gameTrackingMeta(game);
    let amount = gameSessionAmount(game);
    let estimate = gameEstimatedMinutes(game, amount);

    if (meta.mode === "minutes") {
      if (gentle) amount = Math.min(amount, 30, playBudget);
      else if (playBudget <= 15) amount = Math.min(amount, 15);
      else if (playBudget <= 30) amount = Math.min(amount, 30);
      else if (playBudget <= 45) amount = Math.min(amount, 45);
      else if (playBudget <= 60) amount = Math.min(amount, 60);
      amount = Math.max(10, Math.min(amount,playBudget));
      estimate = amount;
    } else if (estimate > playBudget && amount > 1) {
      amount = Math.max(1, Math.floor(amount * Math.max(0.35, playBudget / estimate)));
      estimate = gameEstimatedMinutes(game, amount);
    }

    const goals = Array.isArray(game.goals) ? game.goals.filter(goal => !goal.done) : [];
    const goal = goals.find(item => item.id === game.lastGoalId) || goals[0] || null;
    const safeGoalText = goal ? (window.LifeRPGGames?.safeGoalLabel?.(goal) || goal.text) : "";
    const base = meta.mode === "minutes"
      ? `Play ${game.title} for ${gameAmountLabel(game, amount)}`
      : `${game.title}: complete ${gameAmountLabel(game, amount)}`;
    const trialSuffix = game.status === "backlog" ? " Allow ~15 min extra for getting started. Then decide whether it belongs in your active rotation." : "";
    return {
      trackingMode: meta.mode,
      amount,
      minutesEstimate: estimate + onboarding,
      goalId: goal?.id || null,
      label: `${goal ? `${base} while working toward “${safeGoalText}”` : base}.${trialSuffix}`.replace(/\.\./g, ".")
    };
  }

  function bookDemand(book) {
    const role = book.role || "fun";
    let demand = ({ fun: 0.7, growth: 0.9, knowledge: 1.15, japanese: 1.2, work: 1.35 })[role] ?? 0.9;
    if (book.source === "audio") demand -= 0.2;
    if (book.readingEffort==="low") demand=0.65;
    else if (book.readingEffort==="medium") demand=1;
    else if (book.readingEffort==="high") demand=1.55;
    return clamp(demand, 0.2, 2.2);
  }

  function bookGoalMinutes(goal) {
    return Math.max(1,Number(goal?.minutesEstimate)|| (goal?.type==="minutes"?Number(goal.amount||0):goal?.type==="pages"?Number(goal.amount||0)*2:25));
  }

  function bookGoal(book, slot, checkIn) {
    const budget = TIME_BUDGET[checkIn.time] ?? 30;
    const capacity = effectiveCapacity(checkIn);
    const gentle = slot === "gentle" || checkIn.gentle || capacity < 1;
    const title = book.title || "this book";
    const serial=book.kind && book.kind!=="book";
    const preferred=book.preferredGoal||"auto";
    const learning=(book.role||"fun")!=="fun";
    const configured=Number(book.preferredSessionMinutes)>0 ? Math.min(180,Math.max(1,Number(book.preferredSessionMinutes))) : null;
    const defaultMinutes=learning?15:gentle?15:20;
    const session=configured||defaultMinutes;
    // Explicit goals survive; Auto uses time for learning material and dense reading.
    const useTime=book.source==="audio" || preferred==="minutes" || (preferred==="auto" && (learning||book.readingEffort==="high"));
    if(useTime) {
      const amount=Math.max(1,Math.min(session,Math.max(1,budget)));
      return {type:"minutes",amount,minutesEstimate:amount,label:`${book.source==="audio"?"Listen to":"Read"} ${title} for ${amount} minutes at your own pace`};
    }
    if(serial || preferred==="chapter"){
      const volumes=serial&&book.kind!=="fanfiction"&&book.progressUnit==="volumes";
      const unit=volumes?"volume":"chapter";
      const current=Number(volumes?book.currentVolume:book.currentChapter)||0;
      return {type:"chapter",unit,amount:1,minutesEstimate:configured||25,label:serial?`Read ${unit} ${current+1} of ${title}`:`Read one chapter or section of ${title}`};
    }
    const explicitPages=Number(book.preferredPageGoal)>0?Math.min(500,Math.max(1,Math.floor(Number(book.preferredPageGoal)))):null;
    const pace=book.readingEffort==="high"?3:book.readingEffort==="low"?1:2;
    let amount=explicitPages|| (gentle?5:budget>=60&&capacity>=2?20:slot==="joy"&&budget>=30?15:10);
    if(configured && !explicitPages) amount=Math.max(1,Math.min(amount,Math.floor(configured/pace)));
    const current=Math.max(0,Number(book.currentPage||0));
    if(book.totalPages) amount=Math.min(amount,Math.max(1,Number(book.totalPages)-current));
    const last=book.totalPages&&current+amount>=Number(book.totalPages);
    return {type:"pages",amount,minutesEstimate:configured||amount*pace,label:last?`Read the remaining ${formatNumber(amount)} page${amount===1?"":"s"} of ${title}`:current>0?`Read pages ${Math.floor(current)+1}–${Math.floor(current+amount)} of ${title}`:`Read the first ${formatNumber(amount)} page${amount===1?"":"s"} of ${title}`};
  }

  function adventureGoal(item, slot, checkIn) {
    const budget = TIME_BUDGET[checkIn.time] || 30;
    const capacity = effectiveCapacity(checkIn);
    const gentle = slot === "gentle" || checkIn.gentle || capacity < 1;
    let minutes = Math.max(5, Number(item.sessionMinutes || 30));
    if (gentle) minutes = Math.min(minutes, 20, budget);
    else if (budget <= 15) minutes = Math.min(minutes, 15);
    else if (budget <= 30) minutes = Math.min(minutes, 30);
    else if (budget <= 60) minutes = Math.min(minutes, 45);
    else minutes = Math.min(minutes, 60);

    const action = String(item.nextAction || "").trim();
    if (!action) return { minutes, label: `Spend ${minutes} minutes on ${item.name || "this project"}` };

    const hasConcreteUnit = /\b\d+(?:[.,]\d+)?\s*(?:row|rows|reihe|reihen|step|steps|schritt|schritte|page|pages|seite|seiten|chapter|chapters|kapitel|minute|minutes|min|hour|hours|stunde|stunden|piece|pieces|part|parts)\b/i.test(action);
    const genericStart = /^(?:continue|keep working on|work on|practice|make progress on|do more|weitermachen|weiterarbeiten|üben|daran arbeiten)\b/i.test(action);
    if (genericStart && !hasConcreteUnit) {
      return { minutes, label: `${action.replace(/[.!?]+$/, "")} for ${minutes} minutes` };
    }
    return { minutes, label: action };
  }

  function adventureDemand(item) {
    let demand = ({ low: 0.55, medium: 1.35, high: 2.15 })[item.energy] ?? 1.35;
    const minutes = Number(item.sessionMinutes || 30);
    if (minutes >= 90) demand += 0.55;
    else if (minutes >= 60) demand += 0.3;
    else if (minutes <= 15) demand -= 0.25;
    return clamp(demand, 0.1, 3);
  }

  function effectiveCapacity(checkIn) {
    const sleep = VALUE.sleep[checkIn.sleep] ?? 1;
    const energy = VALUE.energy[checkIn.energy] ?? 1;
    const obligations = VALUE.obligations[checkIn.obligations] ?? 1;
    const stressPenalty = ({ calm: 0, light: 0.05, medium: 0.2, high: 0.48, overload: 0.8 })[checkIn.stress] || 0;
    const moodPenalty = ({ rough: 0.18, meh: 0.07 })[checkIn.mood] || 0;
    let capacity = energy * 0.58 + sleep * 0.25 + obligations * 0.17 - stressPenalty - moodPenalty;
    const workMinutes = Math.max(0, Number(window.LifeRPGTime?.getTodaySummary?.()?.workMinutes || 0));
    if (workMinutes >= 480) capacity -= 1.15;
    else if (workMinutes >= 360) capacity -= 0.8;
    else if (workMinutes >= 240) capacity -= 0.4;
    if (checkIn.gentle) capacity -= 1;
    capacity -= healthRecoveryNeed(checkIn) * 0.38;
    return clamp(capacity, 0, 3);
  }

  function questDemand(quest) {
    const effort = planningEffort(quest);
    let demand = effort === "low" ? 0.55 : effort === "high" ? 2.35 : 1.45;
    const minutes = estimatedMinutes(quest);
    if (minutes >= 75) demand += 0.45;
    else if (minutes >= 45) demand += 0.25;
    else if (minutes && minutes <= 10) demand -= 0.2;

    // Realm is only a small friction hint now. Explicit effort metadata wins.
    if (quest.realm === "Recovery") demand -= 0.15;
    if (quest.realm === "Work") demand += 0.12;
    if (quest.realm === "Health" && effort !== "low") demand += 0.06;
    return clamp(demand, 0.1, 3);
  }

  function matchDemand(capacity, demand) {
    const delta = Math.abs(capacity - demand);
    return 1.6 - delta;
  }

  function estimatedMinutes(quest) {
    const explicit = Number(quest?.planningMinutes || 0);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;

    const session = String(quest?.sessionSize || "").toLowerCase();
    const sessionNumbers = [...session.matchAll(/\d+/g)].map(match => Number(match[0])).filter(Number.isFinite);
    if (sessionNumbers.length >= 2) return (sessionNumbers[0] + sessionNumbers[1]) / 2;
    if (sessionNumbers.length === 1) return sessionNumbers[0];
    if (session.includes("tiny")) return 10;
    if (session.includes("short")) return 25;
    if (session.includes("medium")) return 45;
    if (session.includes("long")) return 75;

    const target = questTargetValue(quest);
    const unit = String(quest.unitLabel || "").toLowerCase();
    if (!target) return 0;
    if (/(min|minute)/.test(unit)) return target;
    if (/(page|seite)/.test(unit)) return target * 2;
    if (/(hour|stunde)/.test(unit)) return target * 60;
    if (/(chapter|kapitel)/.test(unit)) return target * 25;
    return planningEffort(quest) === "low" ? 10 : planningEffort(quest) === "high" ? 45 : 25;
  }

  function suggestedUnits(quest, slot, checkIn) {
    const target = Math.max(0.1, questTargetValue(quest));
    if (quest?.realm === "Recovery" || String(quest?.systemRole || "").startsWith("recovery-")) return target;
    if (!isVariableQuest(quest) || quest?.adaptiveUnits === false) return target;

    const capacity = effectiveCapacity(checkIn);
    let fraction = slot === "gentle" ? 0.45 : slot === "joy" ? 0.65 : 0.8;
    if (capacity < 0.8) fraction *= 0.55;
    else if (capacity < 1.5) fraction *= 0.72;
    else if (capacity > 2.5) fraction = Math.min(1, fraction + 0.2);
    if (checkIn.gentle) fraction *= 0.72;

    const duration = estimatedMinutes(quest);
    const budget = TIME_BUDGET[checkIn.time] || 30;
    if (duration > 0 && duration * fraction > budget) fraction *= budget / (duration * fraction);

    const raw = clamp(target * fraction, Math.min(target, sensibleMinimum(quest)), target);
    return roundFriendly(raw, quest.unitLabel);
  }

  function sensibleMinimum(quest) {
    const unit = String(quest.unitLabel || "").toLowerCase();
    if (/(min|minute)/.test(unit)) return 5;
    if (/(page|seite)/.test(unit)) return 5;
    if (/(hour|stunde)/.test(unit)) return 0.25;
    return 1;
  }

  function roundFriendly(value, unitLabel) {
    const unit = String(unitLabel || "").toLowerCase();
    if (/(min|minute|page|seite|row|reihe|step|schritt)/.test(unit)) {
      if (value >= 20) return Math.max(1, Math.round(value / 5) * 5);
      return Math.max(1, Math.round(value));
    }
    if (value >= 5) return Math.round(value);
    return Math.round(value * 2) / 2;
  }

  function reasonFor(quest, slot, checkIn) {
    const realm = quest.realm || "this Realm";
    const low = effectiveCapacity(checkIn) < 1.25 || checkIn.gentle;
    const busy = ["help", "busy"].includes(checkIn.obligations) || ["none", "little"].includes(checkIn.time);
    const days = daysSinceLast(questLogs(quest.id));

    const recoveryNeed = healthRecoveryNeed(checkIn);
    if (realm === "Recovery" && recoveryNeed >= 2) {
      return `Your body is already using capacity today. Recovery gets priority, and this keeps its full ${formatNumber(questTargetValue(quest))} ${quest.unitLabel || "units"} instead of being shortened just because the day is rough.`;
    }

    if (slot === "joy") {
      if (["help", "busy"].includes(checkIn.obligations)) return `Your fixed load is already ${checkIn.obligations === "help" ? "very heavy" : "busy"}. Care is here to protect some energy or actual life outside obligations, not to add another achievement.`;
      if (days >= 10) return `It's a ${realm} thing you haven't touched in a while, and today's Care slot should include something chosen for you rather than only obligations.`;
      return `It keeps a ${realm} option in the Care slot on purpose, so the plan isn't just a productivity list.`;
    }
    if (slot === "gentle") {
      if (low) return `Your check-in points toward lower friction today. This is tagged ${planningEffortLabel(quest).toLowerCase()} and is roughly ${formatNumber(estimatedMinutes(quest))} minutes, so it fits the smaller battery.`;
      return `This is genuinely optional: a small fallback only if the day leaves enough capacity.`;
    }
    if (slot === "focus" && adaptiveCapacityBand(checkIn) === "high" && planningEffort(quest) === "high") {
      return `Sleep, battery and available time leave room for a bigger move today, so the planner is deliberately surfacing a higher-effort ${realm} option.`;
    }
    if (busy) return `Your available time is limited, so this is a concrete ${realm} move without asking you to browse the whole Quest Board.`;
    if (days >= 14) return `This ${realm} quest has been out of rotation for a while, and today has enough room to bring it back.`;
    return `It matches today's capacity reasonably well and gives the day one clear ${realm} direction.`;
  }

  function reasonForAdventure(item, slot, checkIn) {
    const days = daysSinceTimestamp(item.lastTouchedAt || item.createdAt);
    const progress = item.progressMode === "percent" ? clamp(Number(item.progress || 0), 0, 100) : null;
    const tags = new Set(item.reasonTags || []);
    const lowDay = effectiveCapacity(checkIn) < 1.25 || checkIn.gentle;

    if (slot === "focus") {
      if (tags.has("takes-space")) return `You marked this as something that takes up space, so the planner is giving you one concrete step toward getting that space back.`;
      if (tags.has("deadline")) return `This project has a real deadline attached to it, and today's check-in leaves enough room for one defined next action.`;
      if (tags.has("want-result") && progress !== null && progress >= 60) return `You want the finished result and you're already ${progress}% through it. One specific step is a better Anchor than starting another new thing.`;
      return `This has a defined next action and fits today's capacity, so it can act as today's Anchor without turning the whole project into today's job.`;
    }
    if (slot === "gentle" && item.energy === "low") {
      return `This is a low-friction project with a concrete stopping point, so it still fits if the day gets heavier than expected.`;
    }
    if (progress !== null && progress >= 75) {
      return `You're already ${progress}% through this, so one specific next step has a good chance of creating visible momentum.`;
    }
    if (tags.has("takes-space") && days >= 7) {
      return `This has been sitting around for ${humanDays(days)} and it literally takes up space. One small step moves it toward being out of the way.`;
    }
    if (days >= 14) {
      return `You chose this for yourself, but haven't touched it in ${humanDays(days)}. The planner is bringing back one concrete step instead of the whole project.`;
    }
    if (tags.has("fun")) {
      return `This is here on purpose because today's plan should contain something you actually chose for fun, not only things that need doing.`;
    }
    if (lowDay) {
      return `Its next action is specific enough to stop after one session, which keeps the commitment small on a lower-capacity day.`;
    }
    return `It fits today's time and energy reasonably well, and the next action is already defined so you don't have to decide how to start.`;
  }

  function rebalanceForHeavierDay() {
    const day = todayRecord();
    if (!day?.checkIn) return;

    const timeOrder = ["plenty", "decent", "little", "none"];
    const loadOrder = ["open", "normal", "busy", "help"];
    const timeIndex = Math.max(0, timeOrder.indexOf(day.checkIn.time));
    const loadIndex = Math.max(0, loadOrder.indexOf(day.checkIn.obligations));
    const actualWork = Math.max(0, Number(window.LifeRPGTime?.getTodaySummary?.()?.workMinutes || 0));
    let nextTime = timeOrder[Math.min(timeOrder.length - 1, timeIndex + 1)] || day.checkIn.time;
    let nextLoad = loadOrder[Math.min(loadOrder.length - 1, loadIndex + 1)] || day.checkIn.obligations;
    if (actualWork >= 420) {
      nextTime = "none";
      nextLoad = "help";
    } else if (actualWork >= 300) {
      nextTime = ["none", "little"].includes(day.checkIn.time) ? day.checkIn.time : "little";
      nextLoad = day.checkIn.obligations === "help" ? "help" : "busy";
    }

    if (nextTime === day.checkIn.time && nextLoad === day.checkIn.obligations) {
      app.showToast?.("The plan is already using the heaviest day setting.");
      return;
    }

    day.checkIn = { ...day.checkIn, time: nextTime, obligations: nextLoad };
    if (nextLoad === "help" || nextTime === "none") day.checkIn.gentle = true;
    day.picks = buildPicks(day.checkIn, day.picks || [], day.rerollHistory);
    day.updatedAt = Date.now();
    day.rebalancedAt = Date.now();
    persist("daily-plan-heavier-rebalance");
    app.showToast?.("Plan lightened. Your existing day is allowed to count as the main load.");
  }

  function sourceItemForCandidate(type, id) {
    if (type === "todoist") return window.LifeRPGTodoist?.getTask?.(id) || null;
    if (type === "holiday") return window.LifeRPGHoliday?.goalById?.(id) || null;
    if (type === "quest") return findQuest(id);
    if (type === "series") return window.LifeRPGSeries?.find?.(id) || null;
    if (type === "game") return findGame(id);
    if (type === "book") return findBook(id);
    if (type === "adventure") return findAdventure(id);
    if (type === "kotoba") return eligibleKotobaActivities().find(item => item.id === id) || null;
    if (type === "japanese-media") return eligibleJapanesePractice().find(item => item.id === id) || null;
    return null;
  }

  function swapOptionLabel(candidate, slotId) {
    const { sourceType: type, item } = candidate;
    if (type === "todoist") return {icon:"☑",title:item.content,meta:`Todoist · ~${window.LifeRPGTodoist?.estimatedMinutes?.(item)||20} min · ${item.due?.date||""}`};
    if (type === "holiday") return {icon: '🍁',title:item.title,meta:`Ferienziel · ~${item.minutes} min · ${item.priority === 'must' ? 'Wichtig' : 'Wunsch'}`};
    if (type === "quest") return { icon: realmIcon(item.realm), title: item.name, meta: `${item.realm || "Quest"} · ${sourceEffortLabel(type, item)} · ~${sourceEstimatedMinutes(type, item)} min` };
    if (type === "game") {
      const motivation = window.LifeRPGGames?.motivationMeta?.(item.motivation) || { icon: "🙂", label: "Okay" };
      return { icon: "🎮", title: item.title, meta: `${motivation.icon} ${motivation.label} · ${item.status === "backlog" ? "Want to Play" : "Playing"} · ~${gameEstimatedMinutes(item, gameSessionAmount(item))} min` };
    }
    if (type === "series") return {icon:"📺",title:item.title,meta:"One next episode · Optional"};
    if (type === "book") return { icon: "📚", title: item.title, meta: `${bookRoleMeta(item.role).label} · ~${sourceEstimatedMinutes(type, item)} min` };
    if (type === "adventure") return { icon: "✧", title: item.name, meta: `${item.realm || "Hobbies"} · ${item.nextAction || "Next action ready"}` };
    if (type === "kotoba") return { icon: item.kind === "dungeon" ? "⚔" : "🌸", title: item.title, meta: `Japanese · direct Kotoba action · ~${item.minutes || 15} min` };
    const mode = window.LifeRPGJapanesePractice?.suggestedMode?.(item, slotId) || "listening";
    const modeMeta = window.LifeRPGJapanesePractice?.modeMeta?.(mode) || { icon: "耳", label: "Listening" };
    return { icon: modeMeta.icon, title: `${item.title}${item.nextLabel ? ` · ${item.nextLabel}` : ""}`, meta: `${modeMeta.label} · saved direct link` };
  }

  function openSwapDialog(slotId) {
    if (!SLOTS[slotId]) return;
    const day = todayRecord();
    const current = (day?.picks || []).find(p => p.slot === slotId);
    if (!day?.checkIn || !current || !els.swapDialog) return;
    if(pickCompletion(current).done){app.showToast?.("This action is already complete. Use More ideas for another suggestion.");return;}
    const otherPicks = (day.picks || []).filter(p => p.slot !== slotId);
    const used = new Set(otherPicks.map(p => sourceKey(p.sourceType || "quest", p.sourceId)));
    // The current suggestion must never reappear as a relaxed fallback in its own Swap dialog.
    used.add(sourceKey(current.sourceType || "quest", current.sourceId));
    const usedTypes = otherPicks.map(p => p.sourceType || "quest");
    const usedRealms = otherPicks.map(pickRealm).filter(Boolean);
    const usedGroups = otherPicks.map(p => plannerGroup(p.sourceType || "quest", sourceItemForCandidate(p.sourceType || "quest", p.sourceId))).filter(Boolean);
    const excluded = new Set([...Object.values(day.rerollHistory||{}).flat(), ...(day.batchHistory||[]).flatMap(batch=>(batch.picks||[]).map(p=>sourceKey(p.sourceType||"quest",p.sourceId))), sourceKey(current.sourceType || "quest", current.sourceId)]);
    const sources = [eligibleQuests(), eligibleAdventures(), eligibleBooks(), eligibleGames(), eligibleKotobaActivities(), eligibleJapanesePractice()];
    const candidates = [];
    const remaining = Math.max(0,(TIME_BUDGET[day.checkIn.time] ?? 30)-otherPicks.filter(p=>!pickCompletion(p).done).reduce((n,p)=>n+pickEstimatedMinutes(p,sourceItemForCandidate(p.sourceType||"quest",p.sourceId)),0));
    for (let i = 0; i < 5; i += 1) {
      const candidate = chooseSourceCandidate(slotId, day.checkIn, ...sources, used, excluded, current, usedTypes, usedRealms, usedGroups, remaining);
      if (!candidate) break;
      candidates.push(candidate);
      excluded.add(sourceKey(candidate.sourceType, candidate.item.id));
    }
    swapContext = { slotId, current, candidates };
    if (byId("dailySwapReason")) byId("dailySwapReason").value="";
    if (byId("dailySwapSurprise")) byId("dailySwapSurprise").disabled=!candidates.length;
    if (els.swapTitle) els.swapTitle.textContent = `Pick a better ${SLOTS[slotId].kicker.toLowerCase()} fit`;
    if (els.swapCurrent) {
      const item = sourceItemForCandidate(current.sourceType || "quest", current.sourceId);
      const currentLabel = item ? swapOptionLabel({ sourceType: current.sourceType || "quest", item }, slotId) : { icon: "·", title: "Current suggestion", meta: "" };
      els.swapCurrent.innerHTML = `<span>${currentLabel.icon}</span><div><small>CURRENT</small><strong>${esc(currentLabel.title)}</strong></div>`;
    }
    if (els.swapOptions) els.swapOptions.innerHTML = candidates.length ? candidates.map((candidate, index) => {
      const label = swapOptionLabel(candidate, slotId);
      return `<button class="daily-swap-option-v314dz4" data-daily-swap-option="${index}" type="button"><span>${label.icon}</span><span><strong>${esc(label.title)}</strong><small>${esc(label.meta)}</small></span><em>Choose ›</em></button>`;
    }).join("") : `<p class="muted">No genuinely better alternative is available right now. You can pause the current suggestion for two weeks instead.</p>`;
    els.swapDialog.showModal();
  }

  function closeSwapDialog() {
    if (els.swapDialog?.open) els.swapDialog.close();
    swapContext = null;
  }

  function applySwapCandidate(candidate, { snoozeCurrent = false, reason = byId("dailySwapReason")?.value || "" } = {}) {
    if (!swapContext || !candidate) return;
    const { slotId, current } = swapContext;
    const day = todayRecord();
    if (!day || pickCompletion(current).done) return;
    const currentKey = sourceKey(current.sourceType || "quest", current.sourceId);
    day.rerollHistory ||= { focus: [], joy: [], gentle: [] };
    day.rerollHistory[slotId] ||= [];
    if (!day.rerollHistory[slotId].includes(currentKey)) day.rerollHistory[slotId].push(currentKey);
    day.rerollHistory[slotId] = day.rerollHistory[slotId].slice(-16);
    rememberReroll(currentKey, slotId, snoozeCurrent?"less-often":reason,day.checkIn);
    recordSwapFeedback(day,currentKey,slotId,snoozeCurrent?"less-often":reason);
    const next = makePickFromCandidate(slotId, candidate, day.checkIn, current);
    next.rerolls = Number(current.rerolls || 0) + 1;
    day.picks = (day.picks || []).map(p => p.slot === slotId ? next : p);
    day.updatedAt = Date.now();
    closeSwapDialog();
    persist(snoozeCurrent ? "daily-pick-snooze-swap" : "daily-pick-choice-swap");
  }

  function chooseSwapOption(index) {
    const candidate = swapContext?.candidates?.[index];
    if (candidate) applySwapCandidate(candidate);
  }

  function recordSwapFeedback(day,key,slot,reason) {
    if(!reason)return;
    const history=day.swapFeedback ||= [];
    history.push({sourceKey:key,slot,reason,at:Date.now()});
    day.swapFeedback=history.slice(-32);
  }

  function dismissSwapSuggestion(reason=byId("dailySwapReason")?.value||"") {
    if(!swapContext)return;
    const {slotId,current}=swapContext, day=todayRecord();
    if(!day || pickCompletion(current).done)return;
    const key=sourceKey(current.sourceType||"quest",current.sourceId);
    day.rerollHistory ||= {};
    day.rerollHistory[slotId]=[...new Set([...(day.rerollHistory[slotId]||[]),key])].slice(-16);
    rememberReroll(key,slotId,reason,day.checkIn);
    recordSwapFeedback(day,key,slotId,reason);
    day.picks=(day.picks||[]).filter(p=>p.slot!==slotId);
    day.updatedAt=Date.now();
    closeSwapDialog();persist("daily-pick-dismiss");
  }

  function snoozeSwapSuggestion() {
    if (!swapContext) return;
    const candidate = swapContext.candidates?.[0];
    if (candidate) {
      applySwapCandidate(candidate, { snoozeCurrent: true });
      app.showToast?.("Paused for 2 weeks · Life RPG will stop surfacing that suggestion for a while.");
      return;
    }
    dismissSwapSuggestion("less-often");
    app.showToast?.("Paused for 2 weeks · this slot stays open instead of forcing a bad fit.");
  }

  function rerollSlot(slotId) { openSwapDialog(slotId); }

  function rememberReroll(key, slotId, reason="", checkIn={}) {
    if (!key || reason==="surprise") return;
    const planner = plannerState();
    planner.rerollMemory ||= {};
    const current = planner.rerollMemory[key] || { count: 0, lastDate: todayKey(), lastAt: 0, slots: {} };
    current.count = Math.min(12, Number(current.count || 0) + (["surprise","effort","mood","not-today","already-planned","other"].includes(reason)?0:1));
    current.lastDate = todayKey();
    current.lastAt = Date.now();
    current.slots ||= {};
    current.slots[slotId] = Math.min(12, Number(current.slots[slotId] || 0) + (["surprise","effort","mood","not-today","already-planned","other"].includes(reason)?0:1));
    if (reason && reason!=="surprise") {
      current.reason=reason;
      current.mood=checkIn?.mood||"";
      if(["not-today","already-planned"].includes(reason)) {const next=new Date();next.setHours(24,0,0,0);current.snoozeUntil=Math.max(Number(current.snoozeUntil||0),+next);}
      if(["less-often","not-interested"].includes(reason)) current.snoozeUntil=Math.max(Number(current.snoozeUntil||0),Date.now()+14*86400000);
    }
    planner.rerollMemory[key] = current;
  }

  function openKotobaExternal() {
    // External fallback stays a deliberate button, avoiding popup blockers.
    window.open("https://ttratkb.github.io/kotoba-quest/", "_blank", "noopener");
  }

  async function startKotobaDaily(kind) {
    if (kind === "reviews") {
      const state = app.getState().integrations?.kotoba || {};
      const counts = state.dueSnapshot?.counts || {};
      const total = Math.max(0, Number(counts.vocabularyCore || 0)) + Math.max(0, Number(counts.vocabularyMining || 0)) + Math.max(0, Number(counts.grammar || 0)) + Math.max(0, Number(counts.particles || 0));
      const active = state.quickSession?.status === "active";
      const quick = window.LifeRPGKotobaQuickTraining;
      if (!quick?.startQuick || !quick?.startTiny) throw new Error("In-App Kotoba Quick ist nicht geladen");
      // Up to ten real SRS commits. A partially active session always resumes.
      // The bridge itself displays a usable error if its other app is missing.
      if (active || total > 5) return quick.startQuick();
      return quick.startTiny();
    }
    const url = window.LifeRPGKotobaDungeonBridge?.link?.() || "https://ttratkb.github.io/kotoba-quest/dungeon.html";
    window.open(url, "_blank", "noopener");
  }

  function openQuestLog(questId, suggested) {
    const quest = findQuest(questId);
    if (!quest) return;

    const direct = document.querySelector(`.complete-quest-button[data-quest-id="${cssEscape(questId)}"]`);
    if (direct) {
      direct.click();
      window.setTimeout(() => prefillUnits(suggested), 0);
      return;
    }

    const dialog = byId("completeDialog");
    const id = byId("completeQuestId");
    const title = byId("completeQuestTitle");
    const units = byId("actualUnits");
    if (!dialog || !id || !title || !units) return;
    id.value = quest.id;
    title.textContent = quest.name;
    units.value = suggested || questTargetValue(quest);
    units.min = questTargetValue(quest) < 1 ? "0.1" : "1";
    units.step = questTargetValue(quest) < 1 ? "0.1" : "1";
    units.dispatchEvent(new Event("input", { bubbles: true }));
    dialog.showModal();
  }

  function prefillUnits(value) {
    if (!value) return;
    const input = byId("actualUnits");
    if (!input) return;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function companionPhase(id, state = app.getState()) {
    const flags = state.flags || {};
    if (id === "luca" || id === "guide") return 1;
    if (id === "mina") {
      if (!flags.STORY_MINA_FRIENDSHIP_STARTED) return 0;
      return flags.MINA_CLOSE_FRIEND || flags.MINA_FRIENDSHIP_ESTABLISHED ? 2 : 1;
    }
    if (!["kirishima","bakugo"].includes(id) || !(flags.DYNARIOT_MOVE_IN_COMPLETE || flags.SHARED_APARTMENT_IS_HOME || flags.HOME_SHARED_APARTMENT_ACTIVE)) return 0;
    return flags.SHARED_APARTMENT_EMOTIONAL_HOME_STARTED ? 3 : flags.HOUSEHOLD_FORMATION_PHASE_TWO_COMPLETE || flags.HOUSEHOLD_ROUTINE_STARTED ? 2 : 1;
  }

  function companionPresent(id) {
    if (id === "luca") return true;
    const schedule = window.LifeRPGStoryUI?.getPersonScheduleStatus?.(id);
    if (!schedule || !schedule.unlocked || schedule.working || !schedule.talkReachable || schedule.kind === "private" || schedule.roomId === "private") return false;
    return id === "mina" || schedule.locationKey === "sharedApartment";
  }

  function companionForSavedDay(day) {
    const id = day?.companion?.id;
    return companionById(companionPhase(id) ? id : "luca");
  }

  function dialogueVariant(id, date = todayKey()) {
    const days = plannerState().days || {};
    const valid = value => Number.isInteger(value) && value >= 0 && value < 3;
    const saved = days[date]?.companion;
    if (saved?.id === id && valid(saved.variant)) return saved.variant;
    const draft=plannerState().checkInDraft;
    if(draft?.date===date && draft.companion?.id===id && valid(draft.companion.variant))return draft.companion.variant;
    const prior = Object.keys(days).filter(key => key < date && days[key]?.companion?.id === id).sort().at(-1);
    if (prior) {
      const previous = days[prior].companion.variant;
      if (valid(previous)) return (previous + 1) % 3;
      return (Math.floor(Date.parse(prior + "T00:00:00Z") / 86400000) + 1) % 3;
    }
    return Math.max(0, Math.floor(Date.parse(date + "T00:00:00Z") / 86400000) % 3) || 0;
  }

  function companionForDate() {
    const options=["mina","kirishima","bakugo"].filter(id=>companionPhase(id)&&companionPresent(id));
    if(!options.length)return companionById("guide");
    const history=plannerState().companionHistory||[];
    const last=id=>history.filter(h=>h.id===id&&h.date<todayKey()).at(-1)?.date||"";
    options.sort((a,b)=>last(a).localeCompare(last(b)) || seededRandom(todayKey()+a)-seededRandom(todayKey()+b));
    return companionById(options[0]);
  }

  function companionById(id) {
    if(id==="guide")return {id,name:"Daily Check-in",kicker:"A MOMENT FOR YOU",portrait:"",dialogLine:"Let’s find a plan that fits.",doneLine:"Your plan is ready."};
    if (id === "mina") {
      return {
        id: "mina",
        name: "Mina",
        kicker: "A QUICK CHECK-IN",
        weight: 1,
        portrait: "assets/story/sprites/mina_neutral.png",
        previewLine: "Some mornings, someone from Luca's actual social world may wander into the briefing. Not every day.",
        dialogLine: "Hey! Got a minute for the plan?",
        doneLine: "Okay. That’s enough status-reporting. Be nice to yourself today, babe."
      };
    }
    if (id === "kirishima") {
      return {
        id: "kirishima",
        name: "Kirishima",
        kicker: "A QUICK CHECK-IN",
        weight: 1,
        portrait: "assets/story/characters/kirishima-neutral.png",
        previewLine: "Once everyday life overlaps enough, Kirishima can occasionally check in without turning it into a big conversation.",
        dialogLine: "Hey. What would fit today?",
        doneLine: "Got it. Thanks for telling me straight. Take care of yourself today, alright?"
      };
    }
    if (id === "bakugo") {
      return {
        id: "bakugo",
        name: "Bakugo",
        kicker: "A QUICK CHECK-IN",
        weight: 1,
        portrait: "assets/story/characters/bakugo-neutral.webp",
        previewLine: "On some days, Bakugo's version of checking in is mostly just demanding accurate information.",
        dialogLine: "What’s the plan?",
        doneLine: "There. Accurate status. Don’t make the day harder than it already is."
      };
    }
    return {
      id: "luca",
      name: "Luca",
      kicker: "SELF CHECK-IN",
      weight: 6,
      portrait: "assets/story/portraits/luca_thinking.png",
      previewLine: "Most days can simply begin with Luca checking in with herself.",
      dialogLine: "Let's make this smaller. What kind of day are we actually working with?",
      doneLine: "Okay. That’s enough information. I know what kind of day this is now."
    };
  }

  function companionMarkup(companion, { preview = false, day = null } = {}) {
    const c = companion || companionById("luca");
    const line = preview ? companionPreviewLine(c) : companionDoneLine(c, day);
    return `
      <div class="daily-companion-art-v14 ${escAttr(c.id)}">${companionImage(c)}</div>
      <div class="daily-companion-copy-v14">
        <small>${esc(c.kicker)}</small>
        <strong>${esc(c.name)}</strong>
        <p>${esc(line)}</p>
      </div>`;
  }

  function companionImage(companion, dialog = false) {
    if (!companion?.portrait) return "";
    return `<img src="${escAttr(uiThumb(companion.portrait))}" alt="${escAttr(companion.name)}" class="${dialog ? "daily-dialog-image-v14" : "daily-companion-image-v14"}" loading="lazy" decoding="async" />`;
  }

  function dialogTitleFor(companion) {
    if(companion?.id==="guide")return "A moment for yourself.";
    if (companion?.id === "mina") return "A quick check-in with Mina.";
    if (companion?.id === "kirishima") return "Kirishima's checking in.";
    if (companion?.id === "bakugo") return "A quick check-in with Bakugo.";
    return "Let's make the day smaller.";
  }


  function ensureDayBatchState(day) {
    if (!day || typeof day !== "object") return day;
    if (!Number.isFinite(Number(day.batchIndex)) || Number(day.batchIndex) < 1) day.batchIndex = 1;
    if (!Array.isArray(day.batchHistory)) day.batchHistory = [];
    if (!day.rerollHistory || typeof day.rerollHistory !== "object") day.rerollHistory = { focus: [], joy: [], gentle: [] };
    return day;
  }

  function pickStartMs(pick) {
    const explicit = Number(pick?.pickedAt || 0);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return start.getTime();
  }

  function timeFromValue(value) {
    if (typeof value === "number") return value;
    const parsed = new Date(value || 0).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function localDayStart() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today.getTime();
  }

  function kotobaCompletedReviewCountSince(start) {
    const events = app.getState().rewardLedger?.events || [];
    const confirmed = new Set();
    for (const reward of events) {
      if (!reward || reward.duplicate || reward.source !== "kotoba-quest") continue;
      if (timeFromValue(reward.at) < start) continue;
      if (!["vocab-review", "grammar-review", "particle-review"].includes(String(reward.metadata?.kotobaType || ""))) continue;
      const rawId = String(reward.sourceId || reward.metadata?.kotobaEventId || reward.id || "");
      if (!rawId) continue;
      // Life RPG's two vocabulary directions correspond to ONE Kotoba SRS
      // commit. Never count them twice towards a 'six reviews' plan.
      const id = reward.metadata?.origin === "life-rpg" && reward.metadata?.kotobaType === "vocab-review"
        ? rawId.replace(/:(listening|production)$/, "") : rawId;
      confirmed.add(id);
    }
    return confirmed.size;
  }

  function pickCompletion(pick) {
    if (!pick?.sourceId) return { done: false, progress: 0, progressText: "Not started" };
    if (pick.sourceType === "todoist") {const done=window.LifeRPGTodoist?.isCompleted?.(pick.sourceId);return {done:Boolean(done),progress:done?1:0,progressText:done?"Todoist erledigt ✓":"Todoist-Aufgabe öffnen"};}
    if (pick.sourceType === "holiday") {
      const item = window.LifeRPGHoliday?.goalById?.(pick.sourceId);
      return {done: Boolean(item?.doneAt), progress: item?.doneAt ? 1 : 0, progressText: item?.doneAt ? "Holiday goal done ✓" : "Open holiday goal"};
    }
    const start = pickStartMs(pick);
    const type = pick.sourceType || "quest";

    if (type === "series" && ["comfort","background"].includes(pick.seriesMode)) return {done:Boolean(pick.untrackedDoneAt),progress:pick.untrackedDoneAt?1:0,progressText:pick.untrackedDoneAt?"Enjoyed ✓":"Optional, without episode log"};
    if (type === "series") return window.LifeRPGSeries?.completion?.(pick) || {done:false,progress:0,progressText:"Episode unavailable"};
    if (type === "kotoba") {
      if (pick.kotobaKind === "reviews") {
        // A Daily plan follows actual confirmed Kotoba SRS work, irrespective of
        // whether it happened in this app or directly inside Kotoba Quest.
        const required = Math.max(1, Math.min(10, Math.floor(Number(pick.amount || 5))));
        const progress = kotobaCompletedReviewCountSince(localDayStart());
        const done = progress >= required;
        return { done, progress, progressText: `${Math.min(required, progress)}/${required} Kotoba-Reviews bestätigt${done ? " ✓" : ""}` };
      }
      const event = (app.getState().rewardLedger?.events || []).find(item => item?.source === "kotoba-dungeon" && timeFromValue(item.at) >= start);
      return { done: Boolean(event), progress: event ? 1 : 0, progressText: event ? "Dungeon run completed ✓" : "1 Dungeon run" };
    }

    if (type === "japanese-media") {
      const logs = app.getState().japanesePracticeLibrary?.logs || [];
      const hit = logs.find(log => log?.itemId === pick.sourceId && (!pick.japaneseMode || log.mode === pick.japaneseMode) && timeFromValue(log.at) >= start);
      return { done: Boolean(hit), progress: hit ? Number(hit.minutes || pick.japaneseMinutes || 0) : 0, progressText: hit ? `${Number(hit.minutes || pick.japaneseMinutes || 0)} min logged ✓` : `${Number(pick.japaneseMinutes || 15)} min` };
    }

    if (type === "book") {
      const goal = pick.bookGoal || bookGoal(findBook(pick.sourceId) || {}, pick.slot, todayRecord()?.checkIn || {});
      const logs = bookLogs(pick.sourceId).filter(log => (log.date || dateKeyFromValue(log.at)) === dateKeyFromValue(start) && timeFromValue(log.at) >= start && (!pick.originalBookId || (log.originalBookId||log.bookId)===pick.originalBookId || timeFromValue(log.at)>=pick.bookMergedAt));
      if (goal.type === "chapter") {
        const count = logs.filter(log => log.chapter).length;
        const unit = goal.unit === "volume" ? "volume" : "chapter";
        return { done: count >= 1, progress: count, progressText: count ? `1 ${unit} complete` : `0 / 1 ${unit}` };
      }
      if (goal.type === "minutes") {
        const amount = logs.reduce((sum, log) => sum + Math.max(0, Number(log.minutes || 0)), 0);
        return { done: amount >= Number(goal.amount || 0), progress: amount, progressText: `${formatNumber(amount)} / ${formatNumber(goal.amount)} min` };
      }
      const pages = logs.reduce((sum, log) => sum + Math.max(0, Number(log.pages || 0)), 0);
      return { done: pages >= Number(goal.amount || 0), progress: pages, progressText: `${formatNumber(pages)} / ${formatNumber(goal.amount)} pages` };
    }

    if (type === "game") {
      const game = findGame(pick.sourceId) || {};
      const goal = (pick.gameGoal?.amount ? pick.gameGoal : gameGoal(game, pick.slot, todayRecord()?.checkIn || {}));
      const mode = goal.trackingMode || gameTrackingMeta(game).mode;
      const amount = gameLogs(pick.sourceId)
        .filter(log => timeFromValue(log.at) >= start)
        .filter(log => !log.steamImported || (log.steamDailyVerified === true && Number(log.steamIntervalStartAt || 0) >= start))
        .filter(log => (log.trackingMode || "minutes") === mode)
        .reduce((sum, log) => sum + Math.max(0, Number(log.amount || (mode === "minutes" ? log.minutes : 0) || 0)), 0);
      return { done: amount >= Number(goal.amount || 0), progress: amount, progressText: `${gameAmountLabel(game, amount)} / ${gameAmountLabel(game, goal.amount || 0)}` };
    }

    if (type === "adventure") {
      const logs = adventureLogs(pick.sourceId).filter(log => timeFromValue(log.at) >= start && (!pick.roadmapStepId||log.roadmapStepId===pick.roadmapStepId) && (!pick.nextActionId||log.nextActionId===pick.nextActionId));
      return { done: logs.length > 0, progress: logs.length, progressText: logs.length ? "Next action logged ✓" : "Next action still open" };
    }

    const goal = Number(pick.suggestedUnits || questTargetValue(findQuest(pick.sourceId) || {}));
    const boundId=["curiosity","explain","look","proven-look"].includes(pick.questContext?.kind)?pick.questContext.id:null;
    const progress = (app.getState().completionLog || [])
      .filter(log => log.questId === pick.sourceId && (log.date || dateKeyFromValue(log.at)) === dateKeyFromValue(start) && timeFromValue(log.loggedAt || log.at) >= start && (!boundId || log.recommendationId===boundId))
      .reduce((sum, log) => sum + Math.max(0, Number(log.units || 0)), 0);
    const answerRequired=pick.questContext?.kind==="curiosity";
    const answered=!answerRequired || (app.getState().smartQuests?.curiosity?.items||[]).some(item=>item.id===boundId&&item.status==="done"&&item.answer);
    return { done: progress >= goal - 1e-9 && answered, progress, progressText: `${formatNumber(progress)} / ${formatNumber(goal)}` };
  }

  function bonusIdentity(pick,item=sourceItemForCandidate(pick.sourceType||"quest",pick.sourceId)) {
    if (pick.sourceType==="holiday" && item?.linkedBookId) return sourceKey("book",item.linkedBookId);
    if (pick.sourceType==="holiday" && item?.linkedTodoistId) return sourceKey("todoist",item.linkedTodoistId);
    return sourceKey(pick.sourceType||"quest",pick.sourceId);
  }

  function completionSupportsBonus(pick) {
    if (!pick.pickedAt || !pickCompletion(pick).done) return false;
    const start=pickStartMs(pick);
    if (pick.sourceType==="kotoba" && pick.kotobaKind==="reviews") return kotobaCompletedReviewCountSince(start)>=Math.max(1,Math.min(10,Number(pick.amount||5)));
    if (pick.sourceType==="holiday") {
      const item=window.LifeRPGHoliday?.goalById?.(pick.sourceId);
      if(timeFromValue(item?.doneAt)<start) return false;
      if(!item?.linkedTodoistId) return true;
    }
    if (pick.sourceType==="todoist" || pick.sourceType==="holiday") {
      const id=pick.sourceType==="todoist"?pick.sourceId:window.LifeRPGHoliday?.goalById?.(pick.sourceId)?.linkedTodoistId;
      const receipts=app.getState().todoistBridgeV1?.receipts||{};
      return [receipts[`todoist:${id}:${todayKey()}`],receipts[`todoist:${id}`]].some(r=>r && !r.blocked && timeFromValue(r.at)>=start);
    }
    if (pick.sourceType==="adventure" && (pick.roadmapStepId || pick.nextActionId)) return adventureLogs(pick.sourceId).some(log=>timeFromValue(log.at)>=start && (pick.roadmapStepId ? log.roadmapStepId===pick.roadmapStepId : log.nextActionId===pick.nextActionId));
    return true;
  }

  function legacyBonusPaid(day) {
    return Boolean(day.batchReward?.eventId || (day.batchHistory||[]).some(batch=>batch?.reward?.eventId) ||
      (app.getState().rewardLedger?.events||[]).some(e=>e.source==="daily-batch-clear"&&String(e.sourceId||"").startsWith(`${todayKey()}:`)));
  }

  function maybeAwardIndividualPicks(day) {
    if (!day?.checkIn || legacyBonusPaid(day)) return false;
    const prefix=`${todayKey()}:`;
    const records=day.individualBonuses ||= {};
    const events=app.getState().rewardLedger?.events||[];
    let changed=false, awarded=false;
    for(const event of events) if(event.source==="daily-pick-bonus" && String(event.sourceId).startsWith(prefix) && !records[event.sourceId]) {
      records[event.sourceId]={eventId:event.id,coins:Number(event.coins||0)};changed=true;
    }
    for (const pick of day.picks||[]) {
      if (!pick.individualBonus || !completionSupportsBonus(pick)) continue;
      const sourceId=prefix+(pick.bonusIdentity||bonusIdentity(pick));
      const identity=sourceId.slice(prefix.length),core=window.LifeRPGLibraryDuplicates;
      const alreadyMerged=identity.startsWith("book:")&&core&&Object.keys(records).some(k=>k.startsWith(prefix+"book:")&&core.resolve(app.getState(),k.slice((prefix+"book:").length))===core.resolve(app.getState(),identity.slice(5)));
      if (records[sourceId] || alreadyMerged || (!day.economyPlanVersion && Object.keys(records).length>=MAX_PICK_BONUSES)) continue;
      const reward=app.awardActivity?.({source:"daily-pick-bonus",sourceId,label:"Daily Plan · individual action",coins:day.economyPlanVersion?PICK_BONUS_COINS:3,xp:0,realmXP:0,statXP:0,storyEnergyBase:0,progressionRelevant:false,skipAddOnRewards:true,metadata:{pickKey:sourceId,completedForDate:todayKey()}});
      if(!reward?.eventId) continue;
      records[sourceId]={eventId:reward.eventId,coins:Number(reward.coins||0)};changed=true;awarded=true;
    }
    if(day.economyPlanVersion && !day.planClearBonus && (day.picks||[]).length){
      const existing=events.find(e=>e.source==="daily-plan-clear"&&e.sourceId===todayKey()&&!e.duplicate);
      if(existing){day.planClearBonus={eventId:existing.id,coins:existing.coins};changed=true;}
      else if(day.picks.every(p=>completionSupportsBonus(p))){
        const reward=app.awardActivity?.({source:"daily-plan-clear",sourceId:todayKey(),label:"Daily Plan · all chosen actions",coins:PLAN_CLEAR_COINS,xp:0,realmXP:0,statXP:0,storyEnergyBase:0,progressionRelevant:false,skipAddOnRewards:true});
        if(reward?.eventId){day.planClearBonus={eventId:reward.eventId,coins:reward.coins};changed=true;awarded=true;}
      }
    }
    if(changed)app.saveState({source:"daily-pick-bonus",suppressUiRefresh:true});
    return awarded;
  }

  function wishMarkup() {
    const wish=window.LifeRPGShop?.getCurrentWish?.();
    if(!wish) return '<button class="text-button" type="button" data-daily-wish>Choose a wish in the Shop →</button>';
    const cost=Math.max(0,Number(wish.coinCost)||0),coins=Math.max(0,Number(app.getState().coins)||0);
    return `<button class="daily-wish-progress-p3a" type="button" data-daily-wish><span><strong>${esc(wish.name)}</strong><small>${cost?Math.min(coins,cost)+" / "+cost+" Coins":"View wish"}</small></span>${cost?`<progress max="${cost}" value="${Math.min(coins,cost)}"></progress>`:""}<small>${coins>=cost&&cost?"Within reach ✦":cost?Math.max(0,cost-coins)+" Coins to go":""}</small></button>`;
  }

  function renderBatchStatus(day) {
    if (!els.batchStatus) return;
    if (!day?.checkIn) {els.batchStatus.classList.add("hidden");els.batchStatus.innerHTML="";return;}
    const picks=day.picks||[],completed=picks.filter(p=>pickCompletion(p).done).length;
    const records=Object.values(day.individualBonuses||{}),coins=records.reduce((n,r)=>n+Number(r.coins||0),0)+Number(day.planClearBonus?.coins||0);
    const legacy=legacyBonusPaid(day);
    els.batchStatus.classList.remove("hidden");
    els.batchStatus.innerHTML=`<div class="daily-batch-progress-v23"><span>✿</span><div><strong>${completed}/${picks.length} actions complete · ${coins} bonus Coins</strong><p>${legacy?"Previously earned batch bonus is preserved.":!day.economyPlanVersion&&records.length>=MAX_PICK_BONUSES?"Today's original bonus is collected. Everything else is voluntary.":`Each new recommended action can earn +${day.economyPlanVersion?PICK_BONUS_COINS:3} Coins after its real activity is logged.${day.economyPlanVersion?(day.planClearBonus?" Full-plan bonus collected.":" Optional full-plan bonus: +30 Coins."):" No full set required."}`}</p></div>${Number(day.batchIndex||1)<MAX_BATCHES_PER_DAY?`<button class="secondary-button" type="button" data-daily-new-batch>More ideas</button>`:""}</div>${wishMarkup()}`;
  }

  function startNewBatch() {
    const day=todayRecord();
    if(!day?.checkIn || Number(day.batchIndex||1)>=MAX_BATCHES_PER_DAY)return;
    const excluded=new Set();
    (day.batchHistory||[]).forEach(batch=>(batch.picks||[]).forEach(p=>excluded.add(sourceKey(p.sourceType||"quest",p.sourceId))));
    (day.picks||[]).forEach(p=>excluded.add(sourceKey(p.sourceType||"quest",p.sourceId)));
    Object.values(day.rerollHistory||{}).flat().forEach(key=>excluded.add(key));
    maybeAwardIndividualPicks(day);
    const next=buildPicks(day.checkIn,[],{focus:[],joy:[],gentle:[]},excluded);
    if(!next.length){app.showToast?.("No fresh idea fits right now. There's nothing extra you need to do.");return;}
    day.batchHistory ||= [];
    day.batchHistory.push({batchIndex:Number(day.batchIndex||1),picks:structuredCloneSafe(day.picks||[]),reward:day.batchReward?{...day.batchReward}:null,clearedAt:day.batchClearedAt||null,archivedAt:Date.now()});
    day.batchIndex=Number(day.batchIndex||1)+1;day.picks=next;day.batchReward=null;day.batchClearedAt=null;day.updatedAt=Date.now();
    persist("daily-new-ideas");
  }

  function checkInXPForStreak(streak) {
    const safe = Math.max(1, Math.round(Number(streak || 1)));
    return 5 + Math.min(5, Math.floor((safe - 1) / 2));
  }

  function checkInStoryEnergyForStreak(streak) {
    const safe = Math.max(1, Math.round(Number(streak || 1)));
    return Math.min(1, 0.6 + Math.floor((safe - 1) / 2) * 0.1);
  }

  function checkInCoinsForStreak(streak) {
    const safe = Math.max(1, Math.round(Number(streak || 1)));
    const multiplier = safe >= 90 ? 1.20 : safe >= 30 ? 1.15 : safe >= 7 ? 1.10 : 1;
    return Math.round(10 * multiplier);
  }

  function checkInStreakOnCompletion(planner, key) {
    let streak = 1;
    let cursor = previousDateKey(key);
    while (planner?.days?.[cursor]?.checkIn) {
      streak += 1;
      cursor = previousDateKey(cursor);
      if (streak >= 3650) break;
    }
    return streak;
  }

  function currentCheckInStreak() {
    const planner = plannerState();
    const today = todayKey();
    if (!planner.days?.[today]?.checkIn) return 0;
    return checkInStreakOnCompletion(planner, today);
  }

  function projectedCheckInReward() {
    const planner = plannerState();
    const key = todayKey();
    const existing = planner.days?.[key];
    if (existing?.checkIn) {
      const streak = Number(existing.checkInReward?.streak || checkInStreakOnCompletion(planner, key));
      return {
        xp: Number(existing.checkInReward?.xp || 0),
        storyEnergy: Number(existing.checkInReward?.storyEnergy || 0),
        coins: Number(existing.checkInReward?.coins || 0),
        streak,
        alreadyDone: true
      };
    }
    const streak = checkInStreakOnCompletion(planner, key);
    const xp = checkInXPForStreak(streak);
    const rawStoryEnergy = checkInStoryEnergyForStreak(streak);
    const coins = checkInCoinsForStreak(streak);
    const preview = app.previewActivityReward?.({
      source: "daily-checkin-preview",
      sourceId: key,
      xp,
      realmXP: 0,
      statXP: 0,
      coins,
      storyEnergyBase: rawStoryEnergy,
      progressionRelevant: false
    });
    return {
      xp,
      storyEnergy: Number(preview?.storyEnergy ?? rawStoryEnergy),
      rawStoryEnergy,
      coins: Number(preview?.coins ?? coins),
      streak,
      alreadyDone: false
    };
  }

  function previousDateKey(key) {
    const date = new Date(`${key}T12:00:00`);
    if (Number.isNaN(date.getTime())) return "";
    date.setDate(date.getDate() - 1);
    return dateKey(date);
  }

  function checkInRewardMarkup(reward) {
    if (!reward) {
      const streak = currentCheckInStreak();
      return streak > 0
        ? `<div class="daily-checkin-reward-v271 legacy"><span>✦</span><div><small>CHECK-IN STREAK</small><strong>${streak} day${streak === 1 ? "" : "s"}</strong><p>Older check-ins remain valid; Daily Loop rewards apply to new check-ins.</p></div></div>`
        : "";
    }
    const streak = Math.max(1, Number(reward.streak || 1));
    return `<div class="daily-checkin-reward-v271"><span>+${formatEnergy(reward.storyEnergy || 0)} 🔥</span><div><small>DAILY LOOP REWARD · +${Number(reward.xp || 0)} XP · +${Number(reward.coins || 0)} 🪙</small><strong>${streak} day${streak === 1 ? "" : "s"} in a row</strong><p>Showing up counts. Coin consistency bonuses stay intentionally small: 7, 30 and 90 days nudge the base reward upward without making a missed day punitive.</p></div></div>`;
  }

  function ensureTodayCheckInStoryEnergyReward() {
    const planner = plannerState();
    const key = todayKey();
    const day = planner.days?.[key];
    if (!day?.checkIn) return false;
    const existingReward = day.checkInReward || {};
    const ledger = app.getState().rewardLedger?.events || [];
    const coinAlreadyPaid = ledger.some(event => event?.sourceId === key && Number(event?.coins || 0) > 0 && ["daily-checkin", "daily-checkin-v306-upgrade", "daily-checkin-coin-repair"].includes(event?.source));
    const needsStory = Number(existingReward.storyEnergyVersion || 0) < 2 && Number(existingReward.storyEnergy || 0) <= 0;
    const needsCoins = Number(existingReward.coinVersion || 0) < 1 || (!coinAlreadyPaid && Number(existingReward.coins || 0) <= 0);
    if (!needsStory && !needsCoins) return false;

    const streak = Number(existingReward.streak || checkInStreakOnCompletion(planner, key));
    const requestedStoryEnergy = needsStory ? checkInStoryEnergyForStreak(streak) : 0;
    const requestedCoins = needsCoins ? Math.max(0, checkInCoinsForStreak(streak) - Number(existingReward.coins || 0)) : 0;
    const reward = app.awardActivity?.({
      source: needsCoins && !needsStory ? "daily-checkin-coin-repair" : "daily-checkin-v306-upgrade",
      sourceId: key,
      label: "Daily check-in reward upgrade",
      xp: 0,
      realmXP: 0,
      statXP: 0,
      coins: requestedCoins,
      storyEnergyBase: requestedStoryEnergy,
      progressionRelevant: false,
      at: new Date().toISOString(),
      metadata: { streak, checkIn: true, dailyLoopRewardUpgrade: true, coinEconomy: 2 }
    }) || { storyEnergy: requestedStoryEnergy, rawStoryEnergy: requestedStoryEnergy, coins: requestedCoins };

    day.checkInReward = {
      ...existingReward,
      storyEnergy: needsStory ? Number(reward.storyEnergy || 0) : Number(existingReward.storyEnergy || 0),
      rawStoryEnergy: needsStory ? Number(reward.rawStoryEnergy || requestedStoryEnergy) : Number(existingReward.rawStoryEnergy || 0),
      coins: Number(existingReward.coins || 0) + Number(reward.coins || 0),
      storyEnergyVersion: 2,
      coinVersion: 1,
      streak,
      storyEventId: needsStory ? reward.eventId || existingReward.storyEventId || null : existingReward.storyEventId || null,
      coinEventId: needsCoins ? reward.eventId || existingReward.coinEventId || null : existingReward.coinEventId || null,
      awardedAt: existingReward.awardedAt || Date.now()
    };
    day.updatedAt = Date.now();
    return true;
  }

  function formatEnergy(value) {
    if (typeof app.formatEnergy === "function") return app.formatEnergy(value);
    const n = Number(value || 0);
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  }

  function currentMoment() {
    const hour = new Date().getHours();
    if (hour < 12) return { id: "morning", icon: "☀️", label: "Morning", late: false };
    if (hour < 18) return { id: "daytime", icon: "🌤️", label: "Daytime", late: false };
    return { id: "evening", icon: "🌙", label: "Evening", late: hour >= 21 };
  }

  function momentNoteMarkup(checkIn) {
    const moment = currentMoment();
    let text = "Keep the next action bounded enough that you can actually start it.";
    if (moment.id === "morning") text = checkIn.gentle ? "The morning does not need to become a rescue mission. Start small." : "Use the clearer part of the day for the pick that needs the most initiation.";
    if (moment.id === "daytime") text = "The planner favors things that can fit into the day you are already having, not an imaginary perfect schedule.";
    if (moment.id === "evening") text = moment.late ? "Late-evening picks strongly favor low setup and a clean stopping point." : "High-friction work gets a penalty now; recovery, hobbies and bounded tasks become more attractive.";
    return `<div class="daily-moment-note-v23"><span>${moment.icon}</span><div><small>RIGHT NOW · ${esc(moment.label.toUpperCase())}</small><strong>${esc(text)}</strong></div></div>`;
  }

  function companionPreviewLine(companion) {
    const moment = currentMoment();
    if (companion?.id === "mina") {
      if (moment.id === "morning") return "Sometimes Mina checks in before the day properly gets going. Not every morning — just when it feels natural.";
      if (moment.id === "evening") return "Sometimes Mina checks in near the end of the day.";
      return "Some days, Mina stops by for a quick chat about the day.";
    }
    if (companion?.id === "kirishima") {
      if (moment.id === "evening") return "Sometimes Kirishima checks in at the end of a long day — warm, ordinary, no big dramatic reason required.";
      return "Once everyday life overlaps enough, Kirishima sometimes just asks how Luca is doing because he actually wants to know.";
    }
    if (companion?.id === "bakugo") {
      if (moment.id === "evening") return "Bakugo sometimes asks what is still on the calendar before the evening is over.";
      return "Some days, Bakugo asks what is actually on the schedule.";
    }
    if(companion?.id==="guide")return "Check in at your own pace. No companion is available right now.";
    if (moment.id === "evening") return "Most days can end with Luca checking in with herself about what the day actually felt like.";
    return "Most days can simply begin with Luca checking in with herself.";
  }

  function companionDoneLine(companion, day) {
    const id = companionPhase(companion?.id) ? companion.id : "luca";
    const currentPhase = companionPhase(id);
    const savedPhase = Number(day?.companion?.phase);
    const phase = savedPhase > 0 && day?.companion?.id === id ? Math.min(currentPhase, savedPhase) : 1;
    const variant = dialogueVariant(id, day?.date || todayKey());
    const gentle = day?.checkIn?.gentle === true; // explicit planning preference only
    const base = PLANNING_REACTIONS[id === "guide" ? "kirishima" : id][gentle ? "gentle" : "regular"][variant];
    // Familiarity follows story milestones, never health, XP or hidden affection scores.
    if (phase >= 2 && id === "mina") return ["Okay, friend. ","There we go. ","Deal. "][variant] + base;
    if (phase >= 2 && id === "kirishima") return ["Sounds good. ","Alright, then. ","That's settled. "][variant] + base;
    if (phase >= 2 && id === "bakugo") return ["Good. ","Right. ","There. "][variant] + base;
    return base;
  }

  function sourceEstimatedMinutes(type, item) {
    if (type === "series") return window.LifeRPGSeries?.nextEpisode?.(item)?.minutes || 0;
    if (type === "todoist") return window.LifeRPGTodoist?.estimatedMinutes?.(item) || 20;
    if (type === "holiday") return Math.max(5, Number(item?.minutes || 20));
    if (type === "quest") return estimatedMinutes(item);
    if (type === "game") return gameEstimatedMinutes(item || {}, gameSessionAmount(item || {}));
    if (type === "adventure") return Math.max(10, Number(item?.sessionMinutes || 30));
    if (type === "book") return bookGoalMinutes(bookGoal(item||{},"joy",todayRecord()?.checkIn||{}));
    if (type === "kotoba") return Math.max(5, Number(item?.minutes || 15));
    if (type === "japanese-media") {
      const mode = window.LifeRPGJapanesePractice?.suggestedMode?.(item, "focus") || "listening";
      return Math.max(5, Number(window.LifeRPGJapanesePractice?.recommendedMinutes?.(item, mode, "focus") || 15));
    }
    return 0;
  }

  function pickEstimatedMinutes(pick, item) {
    const type = pick?.sourceType || "quest";
    if (type === "series") return pick.seriesMinutes || 0;
    if (type === "todoist") return window.LifeRPGTodoist?.estimatedMinutes?.(item) || 20;
    if (type === "holiday") return Math.max(5, Number(item?.minutes || 20));
    if (type === "book") {
      const goal = pick.bookGoal || bookGoal(item || {}, pick.slot, todayRecord()?.checkIn || {});
      return bookGoalMinutes(goal);
    }
    if (type === "game") {
      const goal = (pick.gameGoal?.amount ? pick.gameGoal : gameGoal(item || {}, pick.slot, todayRecord()?.checkIn || {}));
      return Math.max(5, Number(goal.minutesEstimate || gameEstimatedMinutes(item || {}, goal.amount || gameSessionAmount(item || {}))));
    }
    if (type === "adventure") return Math.max(5, Number((pick.adventureGoal || {}).minutes || item?.sessionMinutes || 30));
    if (type === "kotoba") return Math.max(5, Number(pick.minutes || item?.minutes || 15));
    if (type === "japanese-media") return Math.max(5, Number(pick.japaneseMinutes || 15));
    if(type==="quest" && pick.questContext?.minutes) return pick.questContext.minutes;
    if(type==="quest" && item && isTimedQuest(item)) return Number(pick.suggestedUnits||questTargetValue(item));
    return Math.max(1, Math.round(estimatedMinutes(item || {})));
  }

  function sourceEffortLabel(type, item) {
    if (type === "series") return "Low effort";
    if (type === "todoist") return (window.LifeRPGTodoist?.estimatedMinutes?.(item)||20)<=20 ? "Low effort" : "Medium effort";
    if (type === "holiday") return (item?.effort || 'medium') + ' effort';
    if (type === "quest") return planningEffortLabel(item);
    if (type === "adventure") {
      const energy = String(item?.energy || "medium").toLowerCase();
      return energy === "low" ? "Low effort" : energy === "high" ? "High effort" : "Medium effort";
    }
    if (type === "book") {
      const demand = bookDemand(item || {});
      return demand <= 0.8 ? "Low effort" : demand >= 1.25 ? "High effort" : "Medium effort";
    }
    if (type === "kotoba") return item?.kind === "dungeon" ? "Medium effort" : "Low effort";
    if (type === "japanese-media") return item?.difficulty === "hard" ? "Medium effort" : "Low-medium effort";
    if (type === "game") {
      if (item?.status === "backlog") return "Medium effort · new game setup";
      const role = item?.role || "fun";
      return ["challenge", "japanese"].includes(role) ? "Medium effort" : "Low effort";
    }
    return "Medium effort";
  }

  function momentAdjustment(type, item, slot) {
    const moment = currentMoment();
    const realm = sourceRealm(type, item);
    const minutes = sourceEstimatedMinutes(type, item);
    let score = 0;
    if (moment.id === "morning") {
      if (slot === "focus" && ["Work", "Knowledge", "Japanese", "Health"].includes(realm)) score += 0.45;
      if (slot === "gentle" && realm === "Recovery") score -= 0.15;
      return score;
    }
    if (moment.id === "daytime") {
      if (slot === "focus" && ["Home", "Health"].includes(realm)) score += 0.18;
      return score;
    }
    if (slot === "focus" && realm === "Work") score -= moment.late ? 2.2 : 1.2;
    if (slot === "focus" && minutes >= 60) score -= moment.late ? 2.0 : 0.9;
    if (slot === "joy" && ["Hobbies", "Recovery"].includes(realm)) score += 0.65;
    if (slot === "gentle" && realm === "Recovery") score += 0.75;
    if (moment.late && minutes >= 45) score -= 0.8;
    return score;
  }

  function reasonForGame(game, slot, checkIn) {
    if (game.status === "paused") return "A paused game you can optionally resume with one bounded session.";
    const days = daysSinceTimestamp(gameLastPlayedAt(game) || game.createdAt);
    const motivation = window.LifeRPGGames?.motivationMeta?.(game.motivation) || { icon: "🙂", label: "Okay" };
    const openGoals = Array.isArray(game.goals) ? game.goals.filter(goal => !goal.done) : [];
    const progress = game.progressMode === "percent" ? clamp(Number(game.progress || 0), 0, 100) : null;

    if (game.status === "backlog") {
      return `${motivation.icon} ${motivation.label} motivation. This is in Want to Play, but the planner now prefers backlog games you actually feel like starting instead of treating every old Steam purchase equally.`;
    }
    if (["very_high", "high"].includes(game.motivation)) {
      if (["playing", "endless"].includes(game.status) && days <= 3) {
        return `${motivation.icon} ${motivation.label} motivation + active play momentum. You played this recently, so the planner treats that as a reason to continue — not as a cooldown that forces a different game.`;
      }
      return `${motivation.icon} ${motivation.label} motivation. You marked this as something you genuinely want to play now, so it gets priority over lower-interest backlog titles.`;
    }

    if (progress !== null && progress >= 70 && days >= 10) {
      return `You're already ${progress}% through this and haven't played in ${humanDays(days)}. A bounded session keeps the thread alive without turning the evening into a commitment.`;
    }
    if (openGoals.length && days >= 10) {
      return `You still have ${openGoals.length} personal goal${openGoals.length === 1 ? "" : "s"} here, and the game has been out of rotation for ${humanDays(days)}. The planner is surfacing the actual game, not “play something.”`;
    }
    if (slot === "joy") {
      return days >= 7
        ? `This is one of your active games and you haven't returned to it in ${humanDays(days)}. Today's joy slot is allowed to be actual play.`
        : `This is already in your active rotation, so the planner can choose a specific game instead of making you browse your whole backlog.`;
    }
    if (slot === "gentle") {
      return gameTrackingMeta(game).mode === "minutes"
        ? `A short timed session has a clear stopping point and asks for very little setup.`
        : `This game has a small concrete unit — ${gameTrackingMeta(game).plural} — so you can finish a meaningful chunk without committing to an arbitrary timer.`;
    }
    if (game.role === "japanese") {
      return `You marked this game as Japanese / immersion, so a specific play session can count as a concrete language thread rather than another generic study option.`;
    }
    return `This game is already active, and a small defined session gives you something specific to start without deciding from the whole Games shelf.`;
  }

  function reasonForKotoba(item, slot, checkIn) {
    if (item?.kind === "reviews") return `Kotoba has real SRS reviews due, so this is a direct study action: open the saved review session and start. No material search first.`;
    return `The Kotoba Dungeon is already built and playable, so today's Japanese action can be one concrete run instead of an abstract “study Japanese” prompt.`;
  }

  function reasonForJapaneseMedia(item, mode, slot, checkIn) {
    const motivation = window.LifeRPGJapanesePractice?.motivationMeta?.(item?.motivation) || { icon: "🙂", label: "Okay" };
    const modeLabel = mode === "mining" ? "Vocabulary Mining" : "Listening";
    return `${motivation.icon} ${motivation.label} motivation. You chose this material yourself, and the direct link${item?.nextLabel ? ` is already set to your next step (${item.nextLabel})` : " is already saved"}, so ${modeLabel} can start without searching first.`;
  }

  function reasonForBook(book, slot, checkIn) {
    if (book.status === "paused") return "An optional small return to a paused read.";
    if (book.status !== "reading") return "An unread book already in your collection, if you feel like starting something new.";
    const days = daysSinceTimestamp(book.lastReadAt || book.startedAt || book.createdAt);
    const progress = bookProgress(book);
    const role = bookRoleMeta(book.role);

    if (progress !== null && progress >= 55 && days >= 14) {
      return `You're already ${progress}% through this and haven't picked it up in ${humanDays(days)}. One small reading step is more useful than rediscovering it months later.`;
    }
    if (book.continueSeries && book.series && days >= 7) {
      return `You marked ${book.series} as a series you want to continue, and this is the book already in progress. The planner is keeping that thread visible.`;
    }
    if (slot === "joy" && book.role === "fun") {
      return days >= 10
        ? `This is one of your current fun reads and it has been sitting untouched for ${humanDays(days)}. Today's joy slot is a good place to bring it back.`
        : `You marked this as a book you read for fun, so the plan gets something chosen for you rather than another obligation.`;
    }
    if (slot === "gentle") {
      return `Reading gives this day a concrete ${role.label.toLowerCase()} option with a clear stopping point. You can stop at the finish line and still count it as done.`;
    }
    if (["knowledge", "growth", "japanese", "work"].includes(book.role)) {
      return days >= 14
        ? `This ${role.label} book is already in progress and has been out of rotation for ${humanDays(days)}. One specific chunk moves the actual book forward.`
        : `You categorized this as ${role.label}, and it is already in progress, so this is a more specific focus choice than a generic “read something” quest.`;
    }
    return `This book is already marked Reading, and the planner can give it one small finish line instead of making you choose from the whole Library.`;
  }

  function recordCompanion(planner, date, id) {
    planner.companionHistory = (planner.companionHistory || []).filter(item => item.date !== date);
    planner.companionHistory.push({ date, id });
    planner.companionHistory.sort((a, b) => a.date.localeCompare(b.date));
  }

  function sourceKey(type, id) {
    return `${type || "quest"}:${id || ""}`;
  }

  function findGame(id) {
    return app.getState().gameLibrary?.items?.find(game => game.id === id) || null;
  }

  function gameLogs(id) {
    const logs = app.getState().gameLibrary?.logs;
    return Array.isArray(logs) ? logs.filter(log => log.gameId === id) : [];
  }

  function gameTouchedToday(id) {
    return gameLogs(id).some(log => (log.date || dateKeyFromValue(log.at)) === todayKey());
  }

  function gameRoleMeta(role) {
    return ({
      fun: { label: "For Fun", icon: "🎮", realm: "Hobbies" },
      social: { label: "Social", icon: "♡", realm: "Hobbies" },
      japanese: { label: "Japanese", icon: "あ", realm: "Japanese" },
      challenge: { label: "Goals / Challenge", icon: "✦", realm: "Hobbies" }
    })[role] || { label: "For Fun", icon: "🎮", realm: "Hobbies" };
  }

  function formatDuration(minutes) {
    const total = Math.max(0, Math.round(Number(minutes || 0)));
    if (total < 60) return `${total}m`;
    const hours = Math.floor(total / 60);
    const mins = total % 60;
    return mins ? `${hours}h ${mins}m` : `${hours}h`;
  }

  function findBook(id) {
    return app.getState().bookLibrary?.items?.find(book => book.id === id) || null;
  }

  function bookLogs(id) {
    const logs = app.getState().bookLibrary?.logs;
    return Array.isArray(logs) ? logs.filter(log => log.bookId === id) : [];
  }

  function bookTouchedToday(id) {
    return bookLogs(id).some(log => (log.date || dateKeyFromValue(log.at)) === todayKey());
  }

  function bookProgress(book) {
    const total = Number(book?.totalPages || 0);
    if (!total) return null;
    return Math.floor(clamp(Number(book.currentPage || 0) / total * 100, 0, 100));
  }

  function bookRoleMeta(role) {
    return ({
      fun: { label: "For Fun", icon: "🌸", realm: "Hobbies" },
      knowledge: { label: "Knowledge", icon: "📚", realm: "Knowledge" },
      growth: { label: "Personal Growth", icon: "✨", realm: "Knowledge" },
      japanese: { label: "Japanese", icon: "あ", realm: "Japanese" },
      work: { label: "Work", icon: "📎", realm: "Work" }
    })[role] || { label: "For Fun", icon: "🌸", realm: "Hobbies" };
  }

  function findAdventure(id) {
    return app.getState().sideAdventures?.items?.find(item => item.id === id) || null;
  }

  function adventureLogs(id) {
    const logs = app.getState().sideAdventures?.logs;
    return Array.isArray(logs) ? logs.filter(log => log.adventureId === id) : [];
  }

  function adventureTouchedToday(id) {
    return adventureLogs(id).some(log => (log.date || dateKeyFromValue(log.at)) === todayKey());
  }

  function daysSinceTimestamp(value) {
    if (!value) return 30;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 30;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    return Math.max(0, Math.floor((today - date) / 86400000));
  }

  function humanDays(days) {
    if (days < 7) return `${days} day${days === 1 ? "" : "s"}`;
    if (days < 35) {
      const weeks = Math.floor(days / 7);
      return `${weeks} week${weeks === 1 ? "" : "s"}`;
    }
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? "" : "s"}`;
  }

  function findQuest(id) {
    return app.getQuestById?.(id) || app.getQuestCatalog?.().find(quest => quest.id === id) || null;
  }

  function questLogs(questId) {
    return (app.getState().completionLog || []).filter(log => log.questId === questId);
  }

  function todayQuestUnits(questId) {
    const today = todayKey();
    return questLogs(questId)
      .filter(log => (log.date || dateKeyFromValue(log.at)) === today)
      .reduce((sum, log) => sum + Number(log.units || 0), 0);
  }

  function wasDoneYesterday(questId) {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    const key = dateKey(date);
    return questLogs(questId).some(log => dateKeyFromValue(log.at) === key);
  }

  function daysSinceLast(logs) {
    if (!logs.length) return 30;
    const times = logs.map(log => new Date(log.at).getTime()).filter(Number.isFinite);
    if (!times.length) return 30;
    return Math.max(0, Math.floor((Date.now() - Math.max(...times)) / 86400000));
  }

  function cooldownPenalty(quest, logs) {
    const raw = quest.cooldownDays ?? quest.cooldown;
    const cooldown = typeof raw === "number" ? raw : Number.parseFloat(raw);
    if (!Number.isFinite(cooldown) || cooldown <= 0 || !logs.length) return 0;
    const since = daysSinceLast(logs);
    return since < cooldown ? 5 + (cooldown - since) * 0.5 : 0;
  }

  function goalLabel(quest, goal) {
    const unit = friendlyUnitLabel(quest.unitLabel, goal);
    if (!isVariableQuest(quest) && Number(goal) === 1 && /task|session|time|clear/i.test(unit)) return "Complete it once";
    return `${formatNumber(goal)} ${unit}`;
  }

  function friendlyUnitLabel(label, value) {
    const raw = String(label || "unit").trim();
    if (Number(value) === 1) {
      return raw.replace(/s$/i, "");
    }
    return raw;
  }

  function realmIcon(realm) {
    return ({ Work: "📎", Health: "🌱", Recovery: "☕", Home: "🏠", Japanese: "🌸", Knowledge: "📚", Hobbies: "🎨" })[realm] || "✦";
  }

  function seededJitter(seed) {
    return (seededRandom(seed) - 0.5) * 0.7;
  }

  function seededRandom(seed) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h += h << 13; h ^= h >>> 7; h += h << 3; h ^= h >>> 17; h += h << 5;
    return ((h >>> 0) % 1000000) / 1000000;
  }

  function todayKey() {
    return dateKey(new Date());
  }

  function daysSinceDateKey(key) {
    if (!key) return 999;
    return daysBetweenDateKeys(key, todayKey());
  }

  function daysBetweenDateKeys(older, newer) {
    const a = new Date(`${older}T12:00:00`);
    const b = new Date(`${newer}T12:00:00`);
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return 999;
    return Math.max(0, Math.round((b - a) / 86400000));
  }

  function dateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function dateKeyFromValue(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : dateKey(date);
  }

  function formatNumber(value) {
    const n = Number(value || 0);
    return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function cssEscape(value) {
    if (window.CSS?.escape) return CSS.escape(String(value ?? ""));
    return String(value ?? "").replace(/(["'\\.#:[\]()=+~*^$|<> ])/g, "\\$1");
  }

  function uiThumb(src) { return window.LifeRPGVisuals?.thumbnail?.(src) || String(src || ""); }
  function esc(value) {
    if (app.escapeHtml) return app.escapeHtml(value);
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function escAttr(value) {
    return esc(value);
  }

  window.LifeRPGDaily = {
    render,
    openBriefing: () => openBriefing(false),
    editBriefing: () => openBriefing(true),
    getToday: () => structuredCloneSafe(todayRecord()),
    reroll: rerollSlot,
    previewPicks: checkIn=>structuredCloneSafe(buildPicks(checkIn)),
    auditCandidates: checkIn=>structuredCloneSafe(auditCandidates(checkIn)),
    getPickCompletion: pick=>pickCompletion(pick), questPreferenceMarkup, setQuestPreference, questPreference
  };

  function structuredCloneSafe(value) {
    if (value == null) return value;
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }
})();

