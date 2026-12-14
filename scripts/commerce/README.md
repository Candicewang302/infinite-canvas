# Ideal 电商创作台本地服务

Ideal 的 /commerce 通过本机地址嵌入三个独立服务。GitHub 保存入口代码、启动脚本和适配补丁。服务源码从原仓库取回，遵循各自许可证。发布网页不会启动这些服务。

| 安装目录 | 上游 | 端口 |
| --- | --- | --- |
| studio0 | [Atlas Marketing Studio](https://github.com/AtlasCloudAI/atlas-marketing-studio/tree/18ec178052f6f97612813997613d88ce34b02fc5) | 3212 |
| studio1 | [ClipForge](https://github.com/xixihhhh/clipforge/tree/dd3b0193060a6c5e7db3d9daaff20a0ca7c5c602) | 3211 |
| mxpage | [MxPage v0.4.1](https://github.com/ziguishian/MxPage/tree/596e89cc53e1e2e9a671275a26576145fb930ea1) | 3213 |

## Windows 新机恢复

准备 Node.js 24、Git、FFmpeg 和 FFprobe。在仓库外新建空目录，把本目录的文件复制进去。在新目录用 PowerShell 7 分段执行，任何命令报错就停止。已有安装直接跳到启动步骤，避免覆盖数据或重新生成密钥。

~~~powershell
git clone https://github.com/AtlasCloudAI/atlas-marketing-studio.git studio0
git -C studio0 checkout --detach 18ec178052f6f97612813997613d88ce34b02fc5
git -C studio0 apply ../studio0.patch
git clone https://github.com/xixihhhh/clipforge.git studio1
git -C studio1 checkout --detach dd3b0193060a6c5e7db3d9daaff20a0ca7c5c602
git -C studio1 apply ../studio1.patch
git clone https://github.com/ziguishian/MxPage.git mxpage
git -C mxpage checkout --detach 596e89cc53e1e2e9a671275a26576145fb930ea1
git -C mxpage apply ../mxpage.patch
~~~

Atlas 使用独立的 SQLite 数据库。云端媒体和模型服务需自行配置。重新运行上游平台准备脚本会覆盖本地 Prisma 适配，请重新复制 prisma.ts。

~~~powershell
Set-Location studio0
npm.cmd ci --ignore-scripts
$env:DEPLOY_TARGET="vercel"
node scripts/prepare-platform.mjs
Remove-Item Env:DEPLOY_TARGET
Copy-Item ../prisma.ts src/generated/platform/prisma.ts
(Get-Content prisma/schema.prisma -Raw).Replace('engineType = "client"', 'engineType = "library"') | Set-Content prisma/local.prisma -Encoding utf8NoBOM
$secret = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
@("DATABASE_URL=file:./ideal.db","NEXTAUTH_SECRET=$secret","NEXTAUTH_URL=http://127.0.0.1:3212") | Set-Content .env.local
$env:DATABASE_URL="file:./ideal.db"
node node_modules/prisma/build/index.js db push --schema prisma/local.prisma
Remove-Item Env:DATABASE_URL
Set-Location ..
~~~

ClipForge 使用与当前 Node.js 版本匹配的 better-sqlite3。安装后检查 /api/health 中的数据库状态。

~~~powershell
Set-Location studio1
$env:ELECTRON_SKIP_BINARY_DOWNLOAD="1"
npx.cmd --yes pnpm@10.33.0 install --frozen-lockfile
Remove-Item Env:ELECTRON_SKIP_BINARY_DOWNLOAD
Set-Location ..
~~~

MxPage 需要独立的应用密钥。请保留本地 .env，勿上传。

~~~powershell
Set-Location mxpage
npm.cmd ci --ignore-scripts
node -e "const fs=require('fs');fs.writeFileSync('.env',fs.readFileSync('.env.example','utf8').replace('replace-with-your-own-long-secret',require('crypto').randomBytes(32).toString('hex')),{flag:'wx'})"
npm.cmd run prisma:generate
npm.cmd run prisma:migrate
Set-Location ..
~~~

## 启动与验收

在三个安装目录的上一级运行 ./start-commerce.ps1 并保持窗口打开。单独启动 Ideal 前端，打开 http://127.0.0.1:3000/commerce 。通过顶栏验证主图与详情页、商品成片、真人种草，分别检查普通和窄窗口。各服务的模型配置、项目和数据独立保存。真实生成会调用所选服务，可能计费。
