/*
 * Mosaic — LMS runtime adapter (published-course copy)
 *
 * One interface (init / setScore / setStatus / commit / finish) over three
 * standards, chosen by the package's manifest + window.MOSAIC_STANDARD:
 *   - SCORM 1.2   (window.API, LMSInitialize…, cmi.core.*)
 *   - SCORM 2004  (window.API_1484_11, Initialize…, cmi.score.scaled / *_status)
 *   - xAPI/TinCan (launch params endpoint/auth/actor → POST statements to the LRS)
 * Falls back to a logging stub when nothing is present so the package still runs
 * when opened locally.
 */
(function (global) {
  "use strict";

  var mode = "none", API = null, connected = false, startTime = null;
  var xapi = null;

  function findAPI(name, win) {
    var tries = 0;
    while (win && win[name] == null && win.parent != null && win.parent !== win) { if (++tries > 200) break; win = win.parent; }
    return win ? win[name] : null;
  }
  function locate(name) {
    var a = findAPI(name, global);
    if (a == null && global.opener) a = findAPI(name, global.opener);
    return a;
  }
  function qp(k) { try { return new global.URLSearchParams(global.location.search).get(k); } catch (e) { return null; } }
  function fmt12(ms) {
    var s = ms / 1000, h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return p(h) + ":" + p(m) + ":" + p(sec.toFixed(2));
  }

  // Some LMSs, SCORM Cloud included, launch with the old Tin Can (0.9) actor:
  // {"name":["Todd"],"mbox":["mailto:…"]} or account:[{accountName,
  // accountServiceHomePage}]. An xAPI 1.0 LRS rejects any statement whose
  // actor has arrays there, so every statement would be refused. Turn it into
  // a 1.0 Agent: plain strings and exactly one identifier.
  function first(v) { return Array.isArray(v) ? v[0] : v; }
  function normalizeActor(a) {
    if (!a || typeof a !== "object") return null;
    var out = { objectType: "Agent" }, name = first(a.name);
    if (name != null && name !== "") out.name = String(name);
    var mbox = first(a.mbox), sha = first(a.mbox_sha1sum), openid = first(a.openid), acct = first(a.account);
    if (mbox) out.mbox = /^mailto:/i.test(mbox) ? String(mbox) : "mailto:" + mbox;
    else if (sha) out.mbox_sha1sum = String(sha);
    else if (openid) out.openid = String(openid);
    else if (acct && typeof acct === "object") {
      var an = acct.name != null ? acct.name : acct.accountName, hp = acct.homePage || acct.accountServiceHomePage;
      if (an == null || !hp) return null;
      out.account = { name: String(an), homePage: String(hp) };
    } else return null;
    return out;
  }

  function detect() {
    var wanted = global.MOSAIC_STANDARD || "scorm12";
    if (wanted === "xapi" || qp("endpoint")) {
      var ep = qp("endpoint");
      if (ep) {
        var actor = qp("actor");
        try { actor = actor ? JSON.parse(actor) : null; } catch (e) { actor = null; }
        xapi = {
          endpoint: ep.replace(/\/?$/, "/"), auth: qp("auth") || "",
          actor: normalizeActor(actor) || { objectType: "Agent", account: { name: "anonymous", homePage: global.location.origin || "https://mosaic.invalid" } },
          registration: qp("registration") || null,
          activityId: qp("activity_id") || qp("activityId") || global.MOSAIC_ACTIVITY_ID || (global.location.href.split(/[?#]/)[0])
        };
        return "xapi";
      }
    }
    // Use the API that matches the package's own manifest first. Many LMSs
    // offer both objects; talking 2004 to a course the LMS imported as 1.2
    // means the LMS never hears it was finished.
    if (wanted === "scorm2004") {
      API = locate("API_1484_11"); if (API) return "2004";
      API = locate("API"); if (API) return "12";
    } else {
      API = locate("API"); if (API) return "12";
      API = locate("API_1484_11"); if (API) return "2004";
    }
    return "none";
  }

  // --- xAPI helpers ---
  function xStatement(verbId, verbName, result) {
    var st = {
      actor: xapi.actor,
      verb: { id: verbId, display: { "en-US": verbName } },
      object: { id: xapi.activityId, definition: { name: { "en-US": (global.MOSAIC_COURSE && global.MOSAIC_COURSE.title) || "Course" }, type: "http://adlnet.gov/expapi/activities/course" } }
    };
    if (xapi.registration) { st.context = { registration: xapi.registration }; }
    if (result) st.result = result;
    return st;
  }
  function xSend(st) {
    try {
      // keepalive lets the last statements (completed, passed) still go out
      // when the learner closes the window right after finishing.
      global.fetch(xapi.endpoint + "statements", {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", "X-Experience-API-Version": "1.0.3", "Authorization": xapi.auth },
        body: JSON.stringify(st)
      }).then(function (res) {
        if (!res.ok) res.text().then(function (t) { console.warn("[mosaic:xapi] LRS refused statement (" + res.status + "):", t.slice(0, 500)); }, function () {});
      }).catch(function (e) { console.warn("[mosaic:xapi] could not reach the LRS:", e && e.message); });
    } catch (e) { /* offline / blocked — non-fatal */ }
  }

  // One "answered" statement per question, so an LRS can report item by item.
  // A question's activity ID is the course's ID plus the question's own ID,
  // which is set when the question is made and kept across re-exports, so
  // fixing a typo and publishing again still lines up with earlier answers.
  // tincan.xml lists the same IDs (see scorm-export.js).
  function questionActivityId(base, qid) { return base + "/question/" + qid; }
  function langMap(text) {
    var m = {}; m[(global.MOSAIC_COURSE && global.MOSAIC_COURSE.lang) || "en"] = String(text == null ? "" : text); return m;
  }
  function interaction(q, r) {
    var kind = q.kind || "single", d = { type: "http://adlnet.gov/expapi/activities/cmi.interaction", name: langMap(q.prompt) }, resp = "";
    if (kind === "truefalse") {
      d.interactionType = "true-false";
      d.correctResponsesPattern = [q.answerIndex === 0 ? "true" : "false"];
      resp = r.selected === 0 ? "true" : r.selected === 1 ? "false" : "";
    } else if (kind === "single" || kind === "multiple") {
      d.interactionType = "choice";
      d.choices = (q.choices || []).map(function (c, i) { return { id: String(i), description: langMap(c) }; });
      var key = kind === "multiple" ? (q.answerIndices || []) : [q.answerIndex];
      d.correctResponsesPattern = [key.join("[,]")];
      var sel = kind === "multiple" ? (r.selected || []).slice().sort(function (a, b) { return a - b; }) : (r.selected == null ? [] : [r.selected]);
      resp = sel.join("[,]");
    } else if (kind === "fill") {
      d.interactionType = "fill-in";
      d.correctResponsesPattern = (q.answers || []).map(String);
      resp = r.text || "";
    } else if (kind === "matching") {
      d.interactionType = "matching";
      d.source = (q.pairs || []).map(function (p, i) { return { id: "L" + i, description: langMap(p.left) }; });
      d.target = (q.pairs || []).map(function (p, i) { return { id: "R" + i, description: langMap(p.right) }; });
      d.correctResponsesPattern = [(q.pairs || []).map(function (p, i) { return "L" + i + "[.]R" + i; }).join("[,]")];
      var m = r.matches || {};
      resp = Object.keys(m).filter(function (k) { return m[k] !== "" && m[k] != null; }).map(function (k) { return "L" + k + "[.]R" + m[k]; }).join("[,]");
    } else if (kind === "dragdrop") {
      d.interactionType = "matching";
      d.source = (q.items || []).map(function (it, i) { return { id: "I" + i, description: langMap(it.text) }; });
      d.target = (q.zones || []).map(function (z, i) { return { id: "Z" + i, description: langMap(z) }; });
      d.correctResponsesPattern = [(q.items || []).map(function (it, i) { return "I" + i + "[.]Z" + it.zone; }).join("[,]")];
      var p = r.placement || {};
      resp = Object.keys(p).map(function (k) { return "I" + k + "[.]Z" + p[k]; }).join("[,]");
    } else {
      d.interactionType = "other";
    }
    return { definition: d, response: resp };
  }

  function courseObjectives() { var c = global.MOSAIC_COURSE; return (c && Array.isArray(c.objectives)) ? c.objectives : []; }
  function objectiveFor(q) {
    if (!q || !q.objectiveId) return null;
    return courseObjectives().filter(function (o) { return o.id === q.objectiveId; })[0] || null;
  }
  function objectiveActivityId(base, oid) { return base + "/objective/" + oid; }

  // SCORM interaction records (cmi.interactions.n), one per submitted answer.
  // 2004 uses the same response format as xAPI; 1.2 is older and stricter:
  // single-character choice ids, "t"/"f", and "wrong" instead of "incorrect".
  function scormId(s) { return String(s).replace(/[^A-Za-z0-9_\-]/g, "_").slice(0, 250); }
  function ch12(i) { return i < 10 ? String(i) : String.fromCharCode(87 + i); } // 0-9, then a-z
  function response12(q, r) {
    var kind = q.kind || "single";
    if (kind === "truefalse") return r.selected === 0 ? "t" : r.selected === 1 ? "f" : "";
    if (kind === "single") return r.selected == null ? "" : ch12(r.selected);
    if (kind === "multiple") return (r.selected || []).slice().sort(function (a, b) { return a - b; }).map(ch12).join(",");
    if (kind === "fill") return String(r.text || "").slice(0, 255);
    if (kind === "matching") { var m = r.matches || {}; return Object.keys(m).filter(function (k) { return m[k] !== "" && m[k] != null; }).map(function (k) { return ch12(+k) + "." + ch12(+m[k]); }).join(","); }
    if (kind === "dragdrop") { var p = r.placement || {}; return Object.keys(p).map(function (k) { return ch12(+k) + "." + ch12(+p[k]); }).join(","); }
    return "";
  }
  var interactionCount = null, objectiveIndex = null;
  function nextInteraction(self) {
    if (interactionCount == null) interactionCount = parseInt(self.getValue("cmi.interactions._count"), 10) || 0;
    return interactionCount++;
  }
  // cmi.objectives.n is keyed by position; find or add the slot for an objective.
  function objectiveSlot(self, oid) {
    if (!objectiveIndex) {
      objectiveIndex = {};
      var n = parseInt(self.getValue("cmi.objectives._count"), 10) || 0;
      for (var i = 0; i < n; i++) objectiveIndex[self.getValue("cmi.objectives." + i + ".id")] = i;
    }
    var key = scormId(oid);
    if (objectiveIndex[key] == null) {
      var next = 0; for (var k in objectiveIndex) next = Math.max(next, objectiveIndex[k] + 1);
      objectiveIndex[key] = next;
      self.setValue("cmi.objectives." + next + ".id", key);
    }
    return objectiveIndex[key];
  }

  var pending = { raw: null, min: 0, max: 100 };

  var Scorm = {
    get connected() { return connected; },
    get standard() { return mode; },

    init: function () {
      startTime = Date.now();
      mode = detect();
      if (mode === "xapi") {
        connected = true;
        xSend(xStatement("http://adlnet.gov/expapi/verbs/initialized", "initialized"));
        return true;
      }
      if (mode === "2004") {
        connected = API.Initialize("") === "true";
        if (connected && this.getValue("cmi.completion_status") === "unknown") { this.setValue("cmi.completion_status", "incomplete"); this.commit(); }
        return connected;
      }
      if (mode === "12") {
        connected = API.LMSInitialize("") === "true";
        if (connected && this.getValue("cmi.core.lesson_status") === "not attempted") { this.setValue("cmi.core.lesson_status", "incomplete"); this.commit(); }
        return connected;
      }
      console.warn("[lms] no LMS/LRS — logging only");
      return false;
    },

    setValue: function (k, v) {
      if (!connected || mode === "xapi") { console.log("[lms:log] set", k, "=", v); return false; }
      return (mode === "2004" ? API.SetValue(k, String(v)) : API.LMSSetValue(k, String(v))) === "true";
    },
    getValue: function (k) {
      if (!connected || mode === "xapi") return "";
      return mode === "2004" ? API.GetValue(k) : API.LMSGetValue(k);
    },

    setScore: function (raw, min, max) {
      min = min == null ? 0 : min; max = max == null ? 100 : max;
      pending.raw = raw; pending.min = min; pending.max = max;
      if (mode === "2004") {
        this.setValue("cmi.score.raw", raw); this.setValue("cmi.score.min", min); this.setValue("cmi.score.max", max);
        this.setValue("cmi.score.scaled", max > min ? ((raw - min) / (max - min)).toFixed(4) : "0");
      } else if (mode === "12") {
        this.setValue("cmi.core.score.raw", raw); this.setValue("cmi.core.score.min", min); this.setValue("cmi.core.score.max", max);
      }
    },

    // Called once each time the learner submits a question. xAPI gets an
    // "answered" statement; SCORM gets a cmi.interactions record. Both name the
    // objective the question tests, when the author linked one.
    answer: function (q, r, correct) {
      if (!connected || !q || !q.id) return false;
      r = r || {};
      var obj = objectiveFor(q);
      if (mode === "xapi") {
        var it = interaction(q, r);
        var ctx = { contextActivities: { parent: [{ id: xapi.activityId, objectType: "Activity" }] } };
        if (obj) ctx.contextActivities.grouping = [{
          id: objectiveActivityId(xapi.activityId, obj.id), objectType: "Activity",
          definition: { type: "http://adlnet.gov/expapi/activities/objective", name: langMap(obj.text) }
        }];
        var st = {
          actor: xapi.actor,
          verb: { id: "http://adlnet.gov/expapi/verbs/answered", display: { "en-US": "answered" } },
          object: { id: questionActivityId(xapi.activityId, q.id), objectType: "Activity", definition: it.definition },
          result: { success: !!correct, response: it.response },
          context: ctx
        };
        if (xapi.registration) st.context.registration = xapi.registration;
        xSend(st);
        return true;
      }
      if (mode !== "12" && mode !== "2004") return false;
      var n = nextInteraction(this), pre = "cmi.interactions." + n + ".";
      var def = interaction(q, r).definition;
      this.setValue(pre + "id", scormId(q.id));
      this.setValue(pre + "type", def.interactionType === "other" ? (mode === "2004" ? "other" : "performance") : def.interactionType);
      if (obj) this.setValue(pre + "objectives.0.id", scormId(obj.id));
      if (mode === "2004") {
        var x = interaction(q, r);
        this.setValue(pre + "timestamp", new Date().toISOString().replace(/\.\d{3}Z$/, "Z"));
        if (def.correctResponsesPattern && def.correctResponsesPattern[0] != null) this.setValue(pre + "correct_responses.0.pattern", def.correctResponsesPattern[0]);
        this.setValue(pre + "learner_response", x.response);
        this.setValue(pre + "result", correct ? "correct" : "incorrect");
        if (q.prompt) this.setValue(pre + "description", String(q.prompt).slice(0, 250));
      } else {
        this.setValue(pre + "student_response", response12(q, r));
        this.setValue(pre + "result", correct ? "correct" : "wrong");
      }
      this.commit();
      return true;
    },

    // Per-objective results, recomputed from every graded answer (resumed ones
    // included): [{ id, correct, answered, total }]. SCORM only; xAPI reports
    // carry the objective on each answered statement instead.
    reportObjectives: function (list) {
      if (!connected || (mode !== "12" && mode !== "2004") || !list || !list.length) return;
      var self = this;
      list.forEach(function (o) {
        if (!o.total) return;
        var i = objectiveSlot(self, o.id), pre = "cmi.objectives." + i + ".";
        var raw = Math.round(100 * o.correct / o.total);
        var done = o.answered >= o.total, ok = o.correct === o.total;
        if (mode === "2004") {
          self.setValue(pre + "score.scaled", (o.correct / o.total).toFixed(4));
          self.setValue(pre + "score.raw", raw); self.setValue(pre + "score.min", 0); self.setValue(pre + "score.max", 100);
          self.setValue(pre + "success_status", done ? (ok ? "passed" : "failed") : "unknown");
          self.setValue(pre + "completion_status", done ? "completed" : "incomplete");
          if (o.text) self.setValue(pre + "description", String(o.text).slice(0, 250));
        } else {
          self.setValue(pre + "score.raw", raw); self.setValue(pre + "score.min", 0); self.setValue(pre + "score.max", 100);
          self.setValue(pre + "status", done ? (ok ? "passed" : "failed") : "incomplete");
        }
      });
      this.commit();
    },

    // status: "passed" | "failed" | "completed" | "incomplete"
    setStatus: function (s) {
      if (mode === "2004") {
        if (s === "passed" || s === "failed") { this.setValue("cmi.success_status", s); this.setValue("cmi.completion_status", "completed"); }
        else if (s === "completed") { this.setValue("cmi.completion_status", "completed"); }
        else { this.setValue("cmi.completion_status", "incomplete"); }
      } else if (mode === "12") {
        this.setValue("cmi.core.lesson_status", s);
      } else if (mode === "xapi") {
        pending.status = s;
      }
    },

    // Resume: where the learner was and what they answered, so closing the
    // course halfway doesn't start them over. SCORM 1.2 caps suspend_data at
    // 4,096 characters, so progress that won't fit keeps only the place.
    saveProgress: function (location, data) {
      if (!connected || (mode !== "12" && mode !== "2004")) return;
      var json = JSON.stringify(data || {});
      if (mode === "12" && json.length > 4000) json = "{}";
      if (mode === "2004") {
        this.setValue("cmi.location", location); this.setValue("cmi.suspend_data", json); this.setValue("cmi.exit", "suspend");
      } else {
        this.setValue("cmi.core.lesson_location", location); this.setValue("cmi.suspend_data", json); this.setValue("cmi.core.exit", "suspend");
      }
      this.commit();
    },
    loadProgress: function () {
      if (!connected || (mode !== "12" && mode !== "2004")) return null;
      var loc = this.getValue(mode === "2004" ? "cmi.location" : "cmi.core.lesson_location");
      var raw = this.getValue("cmi.suspend_data"), data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch (e) { data = null; }
      return loc || data ? { location: loc, data: data } : null;
    },
    // Once the course is finished, the LMS should not offer to resume it.
    clearSuspend: function () {
      if (mode === "2004") this.setValue("cmi.exit", "normal");
      else if (mode === "12") this.setValue("cmi.core.exit", "");
    },

    commit: function () {
      if (!connected || mode === "xapi") return false;
      return (mode === "2004" ? API.Commit("") : API.LMSCommit("")) === "true";
    },

    finish: function () {
      if (!connected) return false;
      if (mode === "xapi") {
        var s = pending.status, result = null;
        if (pending.raw != null && pending.max > pending.min) {
          result = { score: { raw: pending.raw, min: pending.min, max: pending.max, scaled: (pending.raw - pending.min) / (pending.max - pending.min) } };
          if (s === "passed" || s === "failed") result.success = (s === "passed");
        }
        if (s === "passed") xSend(xStatement("http://adlnet.gov/expapi/verbs/passed", "passed", result));
        else if (s === "failed") xSend(xStatement("http://adlnet.gov/expapi/verbs/failed", "failed", result));
        xSend(xStatement("http://adlnet.gov/expapi/verbs/completed", "completed", result || undefined));
        xSend(xStatement("http://adlnet.gov/expapi/verbs/terminated", "terminated"));
        connected = false;
        return true;
      }
      if (mode === "2004") { this.setValue("cmi.session_time", iso8601(Date.now() - startTime)); this.commit(); var ok4 = API.Terminate("") === "true"; connected = false; return ok4; }
      if (mode === "12") { this.setValue("cmi.core.session_time", fmt12(Date.now() - startTime)); this.commit(); var ok = API.LMSFinish("") === "true"; connected = false; return ok; }
      return false;
    }
  };

  function iso8601(ms) { // SCORM 2004 session_time is ISO 8601 duration
    var s = Math.max(0, ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = (s % 60).toFixed(2);
    return "PT" + (h ? h + "H" : "") + (m ? m + "M" : "") + sec + "S";
  }

  global.MosaicScorm = Scorm;
})(window);
