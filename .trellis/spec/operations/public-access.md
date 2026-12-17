# 本站公开登录规则

修改登录、注册、OAuth、邀请码领取或设置页绑定流程前使用。规则由站长于2026-11-21定下、2026-12-18改为同时开放邀请码注册，不是可被客户端参数覆盖的展示偏好。

- 两种进站方式：指定Discord群成员直接登录；其他人用管理员在后台发的邀请码注册邮箱密码账号，一码一号。`src/lib/auth/access-policy.ts`集中提供登录源和群ID解析。
- Discord授权和回调都必须配置至少一个允许群；每次登录/绑定检查成员资格与待验证状态。邀请参数或旧cookie不能替代群检查，配置或外部验证失败不放行。
- 公开领码与LinuxDo授权/回调在服务端返回403，且在解析、占码、建号或外部请求前停止。后台历史配置与记录不等于重新开放公开入口。
- `/login`同时有邮箱密码表单和Discord按钮，`/register?inviteCode=…`可预填邀请码。密码接口保留验证码、限频、封禁和验密；错误密码和未知邮箱使用相同401响应，会话角色只取数据库，客户端role不授予权限。
- 邮箱账号可在个人设置绑定Discord，复用原User和数据，不凭相同邮箱合并账号。旧LinuxDo账号没有密码，需在仍登录的设备上绑定Discord，已退出的由管理员处理。
- 没有密码的账号不能解绑Discord（唯一登录方式），有密码的可以；设置UI的绑定/解绑可用性须与服务端相同。其他旧OAuth来源不能遮住Discord改绑入口。
- 群资格只在新登录/绑定时复核，没有后台退群同步。站内封禁仍在每请求授权检查，不能将保留旧会话描述为已实现即时退群撤权。

- 全站登录成功、有效会话访问及 API Key 验证成功后通过 `auth/ip-tracking.ts` 记录 `UserIpAddress`，包含旧账号的后续访问。只保存账号/IP/首次和最近时间；不采集 Cookie、密钥或完整请求，不自动封禁。
- IP 仅来自受控代理覆盖的 `X-Narra-Client-IP`：本站 Caddy 使用 `header_up X-Narra-Client-IP {remote_host}`，Next 端口只对本机开放。不能回退到用户自报的 X-Forwarded-For/X-Real-IP；前置代理改变时须重新确认来源链。
- IPv4、IPv6 和 IPv4-mapped IPv6 统一规范化；数据库使用 INET 与账号/IP 联合主键。Next after 延后写入，五分钟合并，节流缓存最多一万项，失败可重试；时间更新采用 LEAST/GREATEST 防止并发倒退。
- `/admin/users/ips` 由管理员鉴权保护，按 IP 展示全站关联账号，可切换全部/同 IP 多账号、搜索和分页。查询不向普通用户或公开页面暴露 IP；历史记录从功能启用后开始。

回归入口：`public-auth-policy.test.ts`、`public-login-page.test.tsx`、`discord-oauth.test.ts`、`profile-form-auth-policy.test.tsx`；保留原AuthForm验证码/网络错误测试及OAuth账户冲突、已有绑定不重复赠送测试。
