(async () => {
  const VIEWER_URL = "https://kakitamaudon.github.io/chunithm-viewer/";

  if (!location.href.includes("record/musicGenre/")) {
    alert("CHUNITHM-NETの楽曲一覧ページ（BASIC〜ULTIMA）を開いてから実行してください。");
    return;
  }

  const diffMap = {
    basic: "BASIC",
    advanced: "ADVANCED",
    expert: "EXPERT",
    master: "MASTER",
    ultima: "ULTIMA",
  };

  const pathDiff = Object.keys(diffMap).find((k) =>
    location.pathname.toLowerCase().includes(k)
  );
  const diff = pathDiff ? diffMap[pathDiff] : "MASTER";

  const selectorMap = {
    BASIC: ".bg_basic",
    ADVANCED: ".bg_advanced",
    EXPERT: ".bg_expert",
    MASTER: ".bg_master",
    ULTIMA: ".bg_ultima",
  };

  const boxes = [...document.querySelectorAll(".musiclist_box")]
    .map((el) => {
      const t = el.querySelector(".music_title")?.textContent.trim();
      const s =
        parseInt(
          (
            el.querySelector(".play_musicdata_highscore .text_b")?.textContent ||
            "0"
          ).replace(/,/g, ""),
          10
        ) || 0;
      const p = new URLSearchParams();
      el.querySelectorAll("input[name]").forEach((i) =>
        p.append(i.name, i.value)
      );
      return { title: t, score: s, params: p };
    })
    .filter((x) => x.title && x.score > 0);

  if (boxes.length === 0) {
    alert("プレイ済み（スコア > 0）の楽曲が見つかりませんでした。");
    return;
  }

  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:fixed;inset:0;background:rgba(0,0,0,0.8);color:#fff;z-index:99999;" +
    "display:flex;flex-direction:column;align-items:center;justify-content:center;" +
    "font-family:sans-serif;padding:20px;text-align:center;";
  overlay.innerHTML =
    `<h2 style="margin:0 0 10px;">[${diff}] 読み込み中</h2>` +
    `<div id="chuni-prog">0 / ${boxes.length}</div>` +
    `<p style="font-size:12px;opacity:0.8;margin-top:12px;">※このまま画面を閉じずにお待ちください</p>`;
  document.body.appendChild(overlay);

  const prog = document.getElementById("chuni-prog");
  const songs = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parser = new DOMParser();

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    prog.textContent = `${i + 1} / ${boxes.length} : ${b.title}`;
    let playCount = 0;

    try {
      const res = await fetch(
        "/chuni-mobile/html/mobile/record/musicGenre/sendMusicDetail/",
        {
          method: "POST",
          body: b.params,
          credentials: "same-origin",
        }
      );

      if (res.url.includes("nError") || res.url.toLowerCase().includes("login")) {
        alert(
          "セッション切れまたはアクセス制限が発生しました。ここまで取得した分を送ります。"
        );
        break;
      }

      const html = await res.text();
      const doc = parser.parseFromString(html, "text/html");
      const target = doc.querySelector(selectorMap[diff]) || doc;

      for (const td of target.querySelectorAll(".musicdata_score_title")) {
        if (td.textContent.includes("プレイ回数")) {
          const num = td.nextElementSibling?.textContent
            ?.replace(/,/g, "")
            .match(/\d+/);
          if (num) {
            playCount = parseInt(num[0], 10);
            break;
          }
        }
      }
    } catch (e) {
      console.error(e);
    }

    songs.push({
      title: b.title,
      difficulty: diff,
      playCount,
      score: b.score,
    });

    await sleep(600);
  }

  const payload = {
    type: "CHUNITHM_DATA",
    exportedAt: new Date().toISOString(),
    difficulty: diff,
    songs,
  };

  const openAndSend = () => {
    const win = window.open(VIEWER_URL, "_blank");
    if (!win) {
      alert(
        "ポップアップがブロックされました。下の「ビューワーを開く」ボタンをタップしてください。"
      );
      return;
    }
    const timer = setInterval(() => {
      if (win.closed) {
        clearInterval(timer);
        return;
      }
      win.postMessage(payload, "*");
    }, 500);
    setTimeout(() => clearInterval(timer), 15000);
  };

  openAndSend();

  overlay.innerHTML =
    `<h2 style="margin:0 0 10px;">完了！（${songs.length} 曲）</h2>` +
    `<p style="font-size:13px;margin:0 0 16px;">公開用ビューワーを開いてデータを自動送信しています。</p>` +
    `<button id="chuni-resend" style="padding:10px 18px;border:none;border-radius:6px;background:#2563eb;color:#fff;font-weight:bold;cursor:pointer;margin-bottom:10px;">ビューワーを開く / 再送信</button>` +
    `<button id="chuni-close" style="padding:8px 16px;border:1px solid #fff;border-radius:6px;background:transparent;color:#fff;cursor:pointer;">閉じる</button>`;

  document.getElementById("chuni-resend").onclick = openAndSend;
  document.getElementById("chuni-close").onclick = () => overlay.remove();
})();
