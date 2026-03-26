const express = require("express");
const fs = require("fs");
const path = require("path");
const readline = require("readline");
const SteamTotp = require("steam-totp");
const { LoginSession, EAuthTokenPlatformType } = require("steam-session");

const app = express();
app.use(express.json());

// ===== 配置 =====
// steam账号密码
const ACCOUNT = "";
const PASSWORD = "";
const SHARED_SECRET = ""; // 有就填

const REFRESH_TOKEN_FILE = path.join(__dirname, "refresh_token.json");

let currentCookie = null;

// ===== 工具 =====

function saveRefreshToken(token) {
  fs.writeFileSync(REFRESH_TOKEN_FILE, JSON.stringify({ refreshToken: token }, null, 2));
}

function loadRefreshToken() {
  if (fs.existsSync(REFRESH_TOKEN_FILE)) {
    return JSON.parse(fs.readFileSync(REFRESH_TOKEN_FILE)).refreshToken;
  }
  return null;
}

function ask2FA() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question("请输入2FA：", (code) => {
      rl.close();
      resolve(code.trim());
    });
  });
}

// ===== 核心：获取 cookie =====
async function getCookie() {
  const session = new LoginSession(EAuthTokenPlatformType.WebBrowser);

  return new Promise(async (resolve, reject) => {
    session.on("authenticated", async () => {
      console.log("登录成功");

      const refreshToken = session.refreshToken;
      console.log("refreshToken:", refreshToken);

      saveRefreshToken(refreshToken);

      const cookies = await session.getWebCookies();

      const cookieStr = cookies
        .map((c) => {
          const match = c.match(/^([^=]+)=([^;]+)/);
          return match ? `${match[1]}=${match[2]}` : "";
        })
        .join("; ");

      currentCookie = cookieStr;

      console.log("Cookie已更新");
      resolve(cookieStr);
    });

    try {
      const saved = loadRefreshToken();

      if (saved) {
        console.log("♻️ 用 refreshToken 登录...");
        await session.startWithRefreshToken(saved);
      } else {
        console.log("首次账号密码登录...");

        let code = "";
        if (SHARED_SECRET) {
          code = SteamTotp.generateAuthCode(SHARED_SECRET);
        } else {
          code = await ask2FA();
        }

        await session.startWithCredentials({
          accountName: ACCOUNT,
          password: PASSWORD,
          twoFactorCode: code,
        });
      }
    } catch (err) {
      console.log("refreshToken 失效，重新登录");

      let code = "";
      if (SHARED_SECRET) {
        code = SteamTotp.generateAuthCode(SHARED_SECRET);
      } else {
        code = await ask2FA();
      }

      await session.startWithCredentials({
        accountName: ACCOUNT,
        password: PASSWORD,
        twoFactorCode: code,
      });
    }
  });
}

// ===== 接口 =====

// 刷新 cookie
app.get("/refresh-cookie", async (req, res) => {
  try {
    const cookie = await getCookie();
    res.json({ success: true, cookie });
  } catch (e) {
    res.json({ success: false, error: e.message });
  }
});

// ===== 启动 =====
app.listen(3000, () => {
  console.log("服务启动：http://localhost:3000");
});