(async () => {
  const VIEWER_URL = "https://kakitamaudon.github.io/chunithm-viewer/";
  const GENRE_URL = "/chuni-mobile/html/mobile/record/musicGenre/";
  const DETAIL_URL = "/chuni-mobile/html/mobile/record/musicGenre/sendMusicDetail/";

  const DIFFS = [
    { name: "BASIC", url: "/chuni-mobile/html/mobile/record/musicGenre/sendBasic", selector: ".bg_basic" },
    { name: "ADVANCED", url: "/chuni-mobile/html/mobile/record/musicGenre/sendAdvanced", selector: ".bg_advanced" },
    { name: "EXPERT", url: "/chuni-mobile/html/mobile/record/musicGenre/sendExpert", selector: ".bg_expert" },
    { name: "MASTER", url: "/chuni-mobile/html/mobile/record/musicGenre/sendMaster", selector: ".bg_master" },
    { name: "ULTIMA", url: "/chuni-mobile/html/mobile/record/musicGenre/sendUltima", selector: ".bg_ultima" },
  ];

  if (!location.hostname.includes("chunithm-net.com")) {
    alert("CHUNITHM-NETにログインした状態で実行してください。");
    return;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parser = new DOMParser();

  // 進捗オーバーレイ
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:fixed;inset:0;background:rgba(0,0,0,0.85);color:#fff;z-index:99999;" +
    "display:flex;flex-direction:column;align-items:center;justify-content:center;" +
    "font-family:sans-serif;padding:20px;text-align:center;";
  overlay.innerHTML =
    `<h2 style="margin:0 0 10px;">全難易度データ取得中</h2>` +
    `<div id="chuni-phase" style="font-weight:bold;margin-bottom:6px;">準備中...</div>` +
    `<div id="chuni-prog" style="font-size:14px;">-</div>` +
    `<p style="font-size:12px;opacity:0.8;margin-top:14px;">※曲数が多い場合は数分かかります。<br>画面を閉じずにお待ちください。</p>`;
  document.body.appendChild(overlay);

  const phaseEl = document.getElementById("chuni-phase");
  const progEl = document.getElementById("chuni-prog");

  const allSongs = [];
  let aborted = false;

  try {
    // 1. ジャンル選択ページからトークンを取得
    phaseEl.textContent = "トークンを取得中...";
    const genreRes = await fetch(GENRE_URL, { credentials: "same-origin" });
    const genreDoc = parser.parseFromString(await genreRes.text(), "text/html");
    const genreForm = genreDoc.querySelector("form");

    const baseParams = new URLSearchParams();
    baseParams.set("genre", "99"); // 全ジャンル
    if (genreForm) {
      genreForm.querySelectorAll("input[name]").forEach((inp) => {
        if (inp.type !== "submit" && inp.name !== "genre") {
          baseParams.set(inp.name, inp.value || "");
        }
      });
    }

    // 2. 各難易度の一覧 → 詳細（プレイ回数）を取得
    for (const diff of DIFFS) {
      if (aborted) break;

      phaseEl.textContent = `[${diff.name}] 楽曲一覧を取得中...`;
      progEl.textContent = "一覧を読み込んでいます";
      await sleep(500);

      const listRes = await fetch(diff.url, {
        method: "POST",
        body: baseParams,
        credentials: "same-origin",
      });

      if (listRes.url.includes("nError") || listRes.url.toLowerCase().includes("login")) {
        alert("セッション切れまたは制限画面を検知しました。ここまで取得した分を送ります。");
        aborted = true;
        break;
      }

      const listDoc = parser.parseFromString(await listRes.text(), "text/html");
      const played = [...listDoc.querySelectorAll(".musiclist_box")]
        .map((el) => {
          const title = el.querySelector(".music_title")?.textContent.trim();
          const scoreText = el.querySelector(".play_musicdata_highscore .text_b")?.textContent || "0";
          const score = parseInt(scoreText.replace(/,/g, ""), 10) || 0;
          const params = new URLSearchParams();
          el.querySelectorAll("input[name]").forEach((i) => params.append(i.name, i.value));
          return { title, score, params };
        })
        .filter((x) => x.title && x.score > 0);

      phaseEl.textContent = `[${diff.name}] プレイ回数取得中（全 ${played.length} 曲）`;

      let consecutiveErrors = 0;
      for (let i = 0; i < played.length; i++) {
        const b = played[i];
        progEl.textContent = `${i + 1} / ${played.length} : ${b.title}`;

        let playCount = 0;
        let success = false;

        for (let attempt = 0; attempt < 2; attempt++) {
          await sleep(attempt === 0 ? 600 : 2500);
          try {
            const detailRes = await fetch(DETAIL_URL, {
              method: "POST",
              body: b.params,
              credentials: "same-origin",
            });
            if (detailRes.url.includes("nError") || detailRes.url.toLowerCase().includes("login")) {
              continue;
            }
            const detailDoc = parser.parseFromString(await detailRes.text(), "text/html");
            const target = detailDoc.querySelector(diff.selector) || detailDoc;
            for (const td of target.querySelectorAll(".musicdata_score_title")) {
              if (td.textContent.includes("プレイ回数")) {
                const m = td.nextElementSibling?.textContent?.replace(/,/g, "").match(/\d+/);
                if (m) {
                  playCount = parseInt(m[0], 10);
                  success = true;
                  break;
                }
              }
            }
            if (success) break;
          } catch (e) {
            console.error(e);
          }
        }

        if (!success) {
          consecutiveErrors++;
          if (consecutiveErrors >= 5) {
            alert(`[${diff.name}] 連続エラーが発生したため、ここまでのデータを送信します。`);
            aborted = true;
            break;
          }
        } else {
          consecutiveErrors = 0;
        }

        allSongs.push({
          title: b.title,
          difficulty: diff.name,
          playCount,
          score: b.score,
        });
      }
    }
  } catch (err) {
    alert("取得中にエラーが発生しました: " + err.message);
  }

  const payload = {
    type: "CHUNITHM_DATA",
    exportedAt: new Date().toISOString(),
    difficulty: "ALL",
    songs: allSongs,
  };

  const openAndSend = () => {
    const win = window.open(VIEWER_URL, "_blank");
    if (!win) {
      alert("ポップアップがブロックされました。下の「ビューワーを開く」をタップしてください。");
      return;
    }
    const timer = setInterval(() => {
      if (win.closed) {
        clearInterval(timer);
        return;
      }
      win.postMessage(payload, "*");
    }, 500);
    setTimeout(() => clearInterval(timer), 20000);
  };

  openAndSend();

  overlay.innerHTML =
    `<h2 style="margin:0 0 10px;">完了！（合計 ${allSongs.length} 曲）</h2>` +
    `<p style="font-size:13px;margin:0 0 16px;">ビューワーを開いてデータを自動送信しています。</p>` +
    `<button id="chuni-resend" style="padding:10px 18px;border:none;border-radius:6px;background:#2563eb;color:#fff;font-weight:bold;cursor:pointer;margin-bottom:10px;">ビューワーを開く / 再送信</button>` +
    `<button id="chuni-close" style="padding:8px 16px;border:1px solid #fff;border-radius:6px;background:transparent;color:#fff;cursor:pointer;">閉じる</button>`;

  document.getElementById("chuni-resend").onclick = openAndSend;
  document.getElementById("chuni-close").onclick = () => overlay.remove();
})();
