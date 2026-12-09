/*
 * Mosaic — SCORM 1.2 exporter
 *
 * Assembles a course (document model) into a self-contained SCORM 1.2 package:
 *   imsmanifest.xml + index.html (player) + course-data.js (inlined course) +
 *   the shared renderer, the SCORM wrapper, the player, and play styles.
 *
 * Reuses the SAME renderer the editor uses, so the published output is exactly
 * what was built. Course data is inlined as JS (window.MOSAIC_COURSE) so the
 * package needs no fetch and runs under any LMS, http or file.
 */
(function (global) {
  "use strict";

  var Model = global.MosaicModel;
  var Zip = global.MosaicZip;

  function xmlEscape(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
  }

  function slug(s) {
    return (s || "course").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "course";
  }

  // The manifest identifier is how an LMS tells "an update to this course" from
  // "a different course". It used to come from the title, so renaming a course
  // made the next upload look like a new course and learners lost their progress.
  // Now it is fixed the first time the course is exported and saved with the
  // course. Older courses pin their existing title-based ID, so courses already
  // in an LMS keep updating in place.
  function packageId(course) {
    if (!course.packageId) course.packageId = "mosaic." + slug(course.title);
    return course.packageId;
  }

  function buildManifest(course) {
    var id = xmlEscape(packageId(course));
    var title = xmlEscape(course.title || "Mosaic Course");
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<manifest identifier="' + id + '" version="1.0"\n' +
      '  xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2"\n' +
      '  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2"\n' +
      '  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n' +
      '  xsi:schemaLocation="http://www.imsproject.org/xsd/imscp_rootv1p1p2 imscp_rootv1p1p2.xsd\n' +
      '                      http://www.adlnet.org/xsd/adlcp_rootv1p2 adlcp_rootv1p2.xsd">\n' +
      '  <metadata><schema>ADL SCORM</schema><schemaversion>1.2</schemaversion></metadata>\n' +
      '  <organizations default="org">\n' +
      '    <organization identifier="org">\n' +
      '      <title>' + title + '</title>\n' +
      '      <item identifier="item_1" identifierref="res_1" isvisible="true">\n' +
      '        <title>' + title + '</title>\n' +
      '      </item>\n' +
      '    </organization>\n' +
      '  </organizations>\n' +
      '  <resources>\n' +
      '    <resource identifier="res_1" type="webcontent" adlcp:scormtype="sco" href="index.html">\n' +
      '      <file href="index.html"/>\n' +
      '      <file href="course-data.js"/>\n' +
      '      <file href="config.js"/>\n' +
      '      <file href="renderer.js"/>\n' +
      '      <file href="ai.js"/>\n' +
      '      <file href="interactions.js"/>\n' +
      '      <file href="scorm.js"/>\n' +
      '      <file href="player.js"/>\n' +
      '      <file href="play.css"/>\n' +
      '    </resource>\n' +
      '  </resources>\n' +
      '</manifest>\n';
  }

  function runtimeFiles() { return ["index.html", "course-data.js", "config.js", "renderer.js", "ai.js", "interactions.js", "scorm.js", "player.js", "play.css"]; }

  function buildManifest2004(course) {
    var id = xmlEscape(packageId(course)), title = xmlEscape(course.title || "Mosaic Course");
    var files = runtimeFiles().map(function (f) { return '      <file href="' + f + '"/>'; }).join("\n");
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<manifest identifier="' + id + '" version="1.0"\n' +
      '  xmlns="http://www.imsglobal.org/xsd/imscp_v1p1"\n' +
      '  xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"\n' +
      '  xmlns:adlseq="http://www.adlnet.org/xsd/adlseq_v1p3"\n' +
      '  xmlns:adlnav="http://www.adlnet.org/xsd/adlnav_v1p3"\n' +
      '  xmlns:imsss="http://www.imsglobal.org/xsd/imsss"\n' +
      '  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"\n' +
      '  xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 imscp_v1p1.xsd http://www.adlnet.org/xsd/adlcp_v1p3 adlcp_v1p3.xsd http://www.adlnet.org/xsd/adlseq_v1p3 adlseq_v1p3.xsd http://www.adlnet.org/xsd/adlnav_v1p3 adlnav_v1p3.xsd http://www.imsglobal.org/xsd/imsss imsss_v1p0.xsd">\n' +
      '  <metadata><schema>ADL SCORM</schema><schemaversion>2004 4th Edition</schemaversion></metadata>\n' +
      '  <organizations default="org">\n' +
      '    <organization identifier="org">\n' +
      '      <title>' + title + '</title>\n' +
      '      <item identifier="item_1" identifierref="res_1">\n' +
      '        <title>' + title + '</title>\n' +
      '      </item>\n' +
      '    </organization>\n' +
      '  </organizations>\n' +
      '  <resources>\n' +
      '    <resource identifier="res_1" type="webcontent" adlcp:scormType="sco" href="index.html">\n' +
      files + '\n' +
      '    </resource>\n' +
      '  </resources>\n' +
      '</manifest>\n';
  }

  // xAPI needs an IRI for the course. Set course.activityId to your own URL to
  // control it; otherwise a stable URN from the course id is used.
  function activityId(course) { return course.activityId || ("urn:mosaic:course:" + (course.id || slug(course.title))); }

  // Each question is its own activity: the course ID plus the question's ID
  // (made when the question is created, so it survives edits and re-exports).
  // Must match questionActivityId in runtime/scorm.js.
  // Every cmi.interaction activity needs an interactionType, or LMSs such as
  // SCORM Cloud refuse the whole package ("'null' is not a valid interaction
  // type"). Types, choice IDs and answer patterns must match interaction() in
  // runtime/scorm.js, which sends the same definitions in each statement.
  function interactionXml(e, lang) {
    var kind = e.kind || "single", type = "other", patterns = [], lists = [];
    function comps(tag, arr) {
      return '      <' + tag + '>\n' + arr.map(function (c) {
        return '        <component>\n          <id>' + xmlEscape(c.id) + '</id>\n' +
          '          <description lang="' + lang + '">' + xmlEscape(String(c.text == null ? "" : c.text).slice(0, 200)) + '</description>\n        </component>\n';
      }).join("") + '      </' + tag + '>\n';
    }
    if (kind === "truefalse") {
      type = "true-false"; patterns = [e.answerIndex === 0 ? "true" : "false"];
    } else if (kind === "single" || kind === "multiple") {
      type = "choice";
      patterns = [(kind === "multiple" ? (e.answerIndices || []) : [e.answerIndex]).join("[,]")];
      lists.push(comps("choices", (e.choices || []).map(function (c, i) { return { id: String(i), text: c }; })));
    } else if (kind === "fill") {
      type = "fill-in"; patterns = (e.answers || []).map(String);
    } else if (kind === "matching") {
      type = "matching";
      patterns = [(e.pairs || []).map(function (p, i) { return "L" + i + "[.]R" + i; }).join("[,]")];
      lists.push(comps("source", (e.pairs || []).map(function (p, i) { return { id: "L" + i, text: p.left }; })));
      lists.push(comps("target", (e.pairs || []).map(function (p, i) { return { id: "R" + i, text: p.right }; })));
    } else if (kind === "dragdrop") {
      type = "matching";
      patterns = [(e.items || []).map(function (it, i) { return "I" + i + "[.]Z" + it.zone; }).join("[,]")];
      lists.push(comps("source", (e.items || []).map(function (it, i) { return { id: "I" + i, text: it.text }; })));
      lists.push(comps("target", (e.zones || []).map(function (z, i) { return { id: "Z" + i, text: z }; })));
    }
    patterns = patterns.filter(function (p) { return p !== "" && p != null; });
    return '      <interactionType>' + type + '</interactionType>\n' +
      (patterns.length ? '      <correctResponsePatterns>\n' + patterns.map(function (p) {
        return '        <correctResponsePattern>' + xmlEscape(p) + '</correctResponsePattern>\n';
      }).join("") + '      </correctResponsePatterns>\n' : "") +
      lists.join("");
  }

  function questionActivities(course, lang) {
    var base = activityId(course), out = "";
    (course.slides || []).forEach(function (s) {
      (s.elements || []).forEach(function (e) {
        if (e.type !== "question" || !e.id) return;
        var name = xmlEscape(String(e.prompt || "Question").slice(0, 200));
        out += '    <activity id="' + xmlEscape(base + "/question/" + e.id) + '" type="http://adlnet.gov/expapi/activities/cmi.interaction">\n' +
          '      <name lang="' + lang + '">' + name + '</name>\n' +
          '      <description lang="' + lang + '">' + name + '</description>\n' +
          interactionXml(e, lang) +
          '    </activity>\n';
      });
    });
    return out;
  }

  // Objectives are activities too (statements name them in context.grouping).
  // Must match objectiveActivityId in runtime/scorm.js.
  function objectiveActivities(course, lang) {
    var base = activityId(course);
    return (course.objectives || []).filter(function (o) { return o && o.id && String(o.text || "").trim(); }).map(function (o) {
      var name = xmlEscape(String(o.text).slice(0, 200));
      return '    <activity id="' + xmlEscape(base + "/objective/" + o.id) + '" type="http://adlnet.gov/expapi/activities/objective">\n' +
        '      <name lang="' + lang + '">' + name + '</name>\n' +
        '      <description lang="' + lang + '">' + name + '</description>\n' +
        '    </activity>\n';
    }).join("");
  }

  function buildTincan(course) {
    var title = xmlEscape(course.title || "Mosaic Course"), lang = course.lang || "en";
    return '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<tincan xmlns="http://projecttincan.com/tincan.xsd">\n' +
      '  <activities>\n' +
      '    <activity id="' + xmlEscape(activityId(course)) + '" type="http://adlnet.gov/expapi/activities/course">\n' +
      '      <name lang="' + lang + '">' + title + '</name>\n' +
      '      <description lang="' + lang + '">' + title + '</description>\n' +
      '      <launch lang="' + lang + '">index.html</launch>\n' +
      '    </activity>\n' +
      questionActivities(course, lang) +
      objectiveActivities(course, lang) +
      '  </activities>\n' +
      '</tincan>\n';
  }

  // Fetch the static runtime + shared assets that ship inside every package.
  function loadAssets() {
    var paths = {
      "index.html": "runtime/index.html",
      "play.css": "runtime/play.css",
      "scorm.js": "runtime/scorm.js",
      "player.js": "runtime/player.js",
      "renderer.js": "src/renderer.js",
      "ai.js": "src/ai.js",
      "interactions.js": "src/interactions.js"
    };
    var keys = Object.keys(paths);
    return Promise.all(keys.map(function (k) {
      return fetch(paths[k]).then(function (r) {
        // file:// responses report status 0 even on success (no HTTP layer),
        // so only treat a real HTTP error status as a failure.
        if (!r.ok && r.status !== 0) throw new Error("Could not load " + paths[k] + " (" + r.status + ")");
        return r.text();
      });
    })).then(function (texts) {
      var out = {};
      keys.forEach(function (k, i) { out[k] = texts[i]; });
      return out;
    });
  }

  var SUFFIX = { scorm12: "-scorm12", scorm2004: "-scorm2004", xapi: "-xapi", web: "-web" };

  // standard: "scorm12" (default) | "scorm2004" | "xapi" | "web" (no LMS)
  function buildFiles(course, assets, standard) {
    standard = standard || "scorm12";
    var courseData = "window.MOSAIC_COURSE = " + Model.serialize(course) + ";\n" +
      "window.MOSAIC_STANDARD = " + JSON.stringify(standard) + ";\n" +
      (standard === "xapi" ? "window.MOSAIC_ACTIVITY_ID = " + JSON.stringify(activityId(course)) + ";\n" : "");
    // Deployment hook: orgs (or anyone testing on an LMS) can wire runtime AI by
    // editing this ONE file inside the package — no rebuild. Empty by default:
    // AI features fall back to the built-in offline demo.
    var configStub =
      "// Mosaic deployment config (optional).\n" +
      "// aiProxy: URL of a Mosaic AI proxy endpoint (recommended for production).\n" +
      "// anthropicKey: direct key for TESTING ONLY — anyone who can download\n" +
      "// this package can read it. Never ship a real key to learners.\n" +
      "window.MosaicConfig = window.MosaicConfig || {};\n";
    var entries = [
      { name: "index.html", text: assets["index.html"] },
      { name: "course-data.js", text: courseData },
      { name: "config.js", text: configStub },
      { name: "renderer.js", text: assets["renderer.js"] },
      { name: "ai.js", text: assets["ai.js"] },
      { name: "interactions.js", text: assets["interactions.js"] },
      { name: "scorm.js", text: assets["scorm.js"] },
      { name: "player.js", text: assets["player.js"] },
      { name: "play.css", text: assets["play.css"] }
    ];
    if (standard === "scorm12") entries.unshift({ name: "imsmanifest.xml", text: buildManifest(course) });
    else if (standard === "scorm2004") entries.unshift({ name: "imsmanifest.xml", text: buildManifest2004(course) });
    else if (standard === "xapi") entries.unshift({ name: "tincan.xml", text: buildTincan(course) });
    // "web": no manifest — a plain hostable HTML build
    return entries.map(function (e) { return { name: e.name, bytes: Zip.strToBytes(e.text) }; });
  }

  /** Build the package and return a Blob (used by export + tests). */
  function buildBlob(course, standard) {
    return loadAssets().then(function (assets) {
      return Zip.zipStore(buildFiles(course, assets, standard));
    });
  }

  /** Build + trigger a browser download. */
  function exportScorm(course, standard) {
    return buildBlob(course, standard).then(function (blob) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = slug(course.title) + (SUFFIX[standard || "scorm12"] || "") + ".zip";
      a.click();
      URL.revokeObjectURL(a.href);
    });
  }

  global.MosaicExport = {
    buildManifest: buildManifest,
    packageId: packageId,
    buildBlob: buildBlob,
    exportScorm: exportScorm,
    suffix: function (s) { return SUFFIX[s || "scorm12"] || ""; },
    slug: slug
  };
})(window);
