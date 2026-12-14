import { useState } from "react";
import { ChartLine, CircleHelp } from "lucide-react";
import { hero, pools, type Champion, type Role } from "@/domain/champions";
import type { Game } from "@/domain/games";
import {
  simulateStrength,
  winRatesByDuration,
  advantageWindow,
} from "@/domain/strength";
import { Line, Modal, Select } from "./ui";

export function Strength({
  champ,
  role,
  history,
  opponent,
}: {
  champ: Champion;
  role: Role;
  history: Game[];
  opponent?: string;
}) {
  const options = pools[role].filter((id) => id !== champ.id);
  const [target, setTarget] = useState(
    opponent && options.includes(opponent) ? opponent : options[0],
  );
  const [help, setHelp] = useState(false);
  const model = simulateStrength(champ, role, history);
  const comparison = simulateStrength(hero[target], role);
  const window = advantageWindow(model.values, comparison.values);
  const rates = winRatesByDuration(history);
  const peak = Math.max(...model.values);
  const at = model.values.indexOf(peak);
  return (
    <>
      <header className="strengthHead">
        <h3>
          <ChartLine size={18} />
          强势期模拟
          <button
            className="plain info"
            aria-label="查看强势期模拟方法"
            onClick={() => setHelp(true)}
          >
            <CircleHelp size={15} />
          </button>
        </h3>
        <div className="legend">
          <span>{champ.name}</span>
          <span>
            <Select
              label="曲线对比英雄"
              value={hero[target].name}
              options={options.map((id) => hero[id].name)}
              change={(name) =>
                setTarget(options.find((id) => hero[id].name === name)!)
              }
            />
          </span>
        </div>
      </header>
      <Line
        key={target}
        values={model.values}
        other={comparison.values}
        labels={["0 分", "10", "20", "30", "40 分"]}
        interactive
        minutes={{ events: model.events, compare: hero[target].name, window }}
      />
      <div className="timings">
        <b>
          {window
            ? window.start +
              "–" +
              window.end +
              " 分钟 · 比" +
              hero[target].name +
              "平均高 " +
              window.lead.toFixed(1) +
              " 点"
            : "未发现明显优势时段"}
        </b>
        <span>
          峰值 {at} 分 · {peak} 点
        </span>
        {model.items.map((item) => (
          <span key={item.label}>
            {item.label} {item.measured ? "" : "约"}
            {item.minute} 分
          </span>
        ))}
      </div>
      <header className="rateHead">
        <h3>按对局时长看胜率</h3>
        <small>
          {role} · {champ.name} · {history.length} 场
        </small>
      </header>
      {!history.length ? (
        <small>该分路暂时没有个人样本，曲线使用默认出装时间。</small>
      ) : (
        <>
          <div className="durationRates">
            {rates.map((r) => (
              <div key={r.label}>
                <small>{r.label}</small>
                <strong>{r.rate === null ? "—" : r.rate + "%"}</strong>
                <span className="rateTrack">
                  <span style={{ width: (r.rate ?? 0) + "%" }} />
                </span>
                <small>
                  {r.total ? r.wins + " 胜 / " + r.total + " 场" : "暂无样本"}
                </small>
              </div>
            ))}
          </div>
          <small className="scope">
            仅统计该英雄在当前分路的演示对局。短局和长局的胜率受样本量影响。
          </small>
        </>
      )}
      {help && (
        <Modal title="强势期模拟方法" close={() => setHelp(false)}>
          <p>
            纵轴为 0–100 的相对强度，按分钟计算。模型按英雄特点设置基础曲线，在
            6、11、16
            级和前三件大装完成时叠加短期优势。对手逐渐追上发育，优势随时间衰减。
          </p>
          <p>
            实线优先采用当前分路和英雄的购买时间中位数。标有「约」的节点和对比英雄使用默认出装时间。等级时间均为估算。
          </p>
          <p>
            高亮区域是模拟强度平均领先最多的连续 5 分钟。若平均领先不足 1
            点，就不显示高亮。相同类型英雄可能共用模型。
          </p>
          <p>
            下方胜率按对局结束时间分组，未参与曲线计算。模拟尚未用真实数据校准。
          </p>
        </Modal>
      )}
    </>
  );
}
