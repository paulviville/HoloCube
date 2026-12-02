# Pipeline

Sources: `Holocube (1).pdf` (notes + draft, modified 2026-12-01) and `HoloCube.pdf` (slides, modified 2026-12-01); text extracts in `draft.txt` / `slides.txt`. Notation: [notation.md](notation.md). Column vectors, p' = M p.

| # | Stage | Inputs | Outputs | Equations | Draft § | Slides |
|---|---|---|---|---|---|---|
| 1 | Placement | display pose & scale, viewport pose & scale | Tl, Tr | $`T_l = T(p_d)R(q_d)S(s_d)\,[S(\hat s_r)]`$, $`\hat s_r = s_r/\max(s_r)`$ (optional normalization); $`T_r = T(p_r)R(q_r)S(s_r)`$ | Holocube | 5–9 |
| 2 | Visible faces | local eye $`e_l`$ | per axis $`a`$: $`\sigma_a \in \{-1,0,+1\}`$ | $`e_m = T_l^{-1}e_l`$; $`\sigma_a = +1`$ if $`e_{m,a} > \tfrac12`$, $`-1`$ if $`e_{m,a} < -\tfrac12`$, else $`0`$ | Finding visible faces | 10–12 |
| 3 | Face cameras | $`e_r = T_r T_l^{-1} e_l`$, face corners $`c_i = T_r\,c_i^m`$, box depth $`d_a`$ | $`(V_f, P_f)`$ per visible face | screen basis $`\hat r,\hat u,\hat n`$; $`v_i = c_i - e_r`$; $`n = -v_0\!\cdot\!\hat n`$, $`f = n + d_a`$; $`l=\hat r\!\cdot\! v_0`$, $`r=\hat r\!\cdot\! v_1`$, $`b=\hat u\!\cdot\! v_0`$, $`t=\hat u\!\cdot\! v_2`$; # Pipeline

Sources: `Holocube (1).pdf` (notes + draft, modified 2026-12-01) and `HoloCube.pdf` (slides, modified 2026-12-01); text extracts in `draft.txt` / `slides.txt`. Notation: [notation.md](notation.md). Column vectors, p' = M p.

| # | Stage | Inputs | Outputs | Equations | Draft § | Slides |
|---|---|---|---|---|---|---|
| 1 | Placement | display pose & scale, viewport pose & scale | Tl, Tr | $`T_l = T(p_d)R(q_d)S(s_d)\,[S(\hat s_r)]`$, $`\hat s_r = s_r/\max(s_r)`$ (optional normalization); $`T_r = T(p_r)R(q_r)S(s_r)`$ | Holocube | 5–9 |
| 2 | Visible faces | local eye $`e_l`$ | per axis $`a`$: $`\sigma_a \in \{-1,0,+1\}`$ | $`e_m = T_l^{-1}e_l`$; $`\sigma_a = +1`$ if $`e_{m,a} > \tfrac12`$, $`-1`$ if $`e_{m,a} < -\tfrac12`$, else $`0`$ | Finding visible faces | 10–12 |
| 3 | Face cameras | $`e_r = T_r T_l^{-1} e_l`$, face corners $`c_i = T_r\,c_i^m`$, box depth $`d_a`$ | $`(V_f, P_f)`$ per visible face | screen basis $`\hat r,\hat u,\hat n`$; $`v_i = c_i - e_r`$; $`n = -v_0\!\cdot\!\hat n`$, $`f = n + d_a`$; $`l=\hat r\!\cdot\! v_0`$, $`r=\hat r\!\cdot\! v_1`$, $`b=\hat u\!\cdot\! v_0`$, $`t=\hat u\!\cdot\! v_2`$; P_f = \operatorname{frustum}(l,r,b,t,n,f)`$, $`V_f = M^\top T(-e_r)`$ | Computing the off-axis projection matrix | 13–14 |
| 4 | Remote rendering | $`(V_f, P_f)`$ | RGB-D face frame + the camera used | protocol: `src/remote/protocol.js` | (new) | — |
| 5 | Filtering | texel $`(u,v)`$, window depth $`z`$, $`P_f^{-1}, V_f^{-1}`$ of the frame, $`T_r^{-1}`$ | keep / discard | $`x = P_f^{-1}(2(u,v,z)-1,1)`$, $`x/=x_w`$; $`p_m = T_r^{-1}V_f^{-1}x`$; keep iff $`\lVert p_m\rVert_\infty < \tfrac12`$ | Filtering | 15–20 |
| 6 | Depth embedding | $`p_m`$, $`T_l`$, local camera $`C_l = P_l V_l`$ | fragment depth | $`p_l = T_l p_m`$; $`z_l = \tfrac12\big((C_l p_l)_z/(C_l p_l)_w\big)+\tfrac12`$ | Occlusion and depth embedding | 18–21 |
| 7 | Picking | $`p_l`$ per texel, ray $`(o,\hat d)`$, radius $`\varepsilon`$ | hit point | candidate iff $`\lVert (p_l-o) - ((p_l-o)\!\cdot\!\hat d)\hat d\rVert < \varepsilon`$ and $`(p_l-o)\!\cdot\!\hat d > 0`$; hit $`= \arg\min \lVert p_l - o\rVert`$ | Interactions: picking | 22–24 |
| 8 | Annotations | point $`a_r`$ in remote space | displayed position or hidden | $`a_m = T_r^{-1}a_r`$; hidden iff $`\lVert a_m\rVert_\infty \ge \tfrac12`$; $`a_l = T_l a_m`$ | Annotations and markers | 24 |
