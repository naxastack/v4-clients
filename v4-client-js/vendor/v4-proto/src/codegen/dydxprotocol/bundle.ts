import * as _130 from "./accountplus/accountplus";
import * as _131 from "./accountplus/genesis";
import * as _132 from "./accountplus/models";
import * as _133 from "./accountplus/params";
import * as _134 from "./accountplus/query";
import * as _135 from "./accountplus/tx";
import * as _136 from "./affiliates/affiliates";
import * as _137 from "./affiliates/genesis";
import * as _138 from "./affiliates/query";
import * as _139 from "./affiliates/tx";
import * as _140 from "./assets/asset_policy";
import * as _141 from "./assets/asset";
import * as _142 from "./assets/genesis";
import * as _143 from "./assets/query";
import * as _144 from "./assets/tx";
import * as _145 from "./blocktime/blocktime";
import * as _146 from "./blocktime/genesis";
import * as _147 from "./blocktime/params";
import * as _148 from "./blocktime/query";
import * as _149 from "./blocktime/tx";
import * as _150 from "./bridge/bridge_event_info";
import * as _151 from "./bridge/bridge_event";
import * as _152 from "./bridge/genesis";
import * as _153 from "./bridge/params";
import * as _154 from "./bridge/query";
import * as _155 from "./bridge/tx";
import * as _156 from "./btcbridge/btcbridge";
import * as _157 from "./btcregistry/registry";
import * as _158 from "./clob/block_rate_limit_config";
import * as _159 from "./clob/clob_pair";
import * as _160 from "./clob/equity_tier_limit_config";
import * as _161 from "./clob/finalize_block";
import * as _162 from "./clob/genesis";
import * as _163 from "./clob/liquidations_config";
import * as _164 from "./clob/liquidations";
import * as _165 from "./clob/matches";
import * as _166 from "./clob/mev";
import * as _167 from "./clob/operation";
import * as _168 from "./clob/order_removals";
import * as _169 from "./clob/order";
import * as _170 from "./clob/process_proposer_matches_events";
import * as _171 from "./clob/query";
import * as _172 from "./clob/spot_resource_params";
import * as _173 from "./clob/stateful_spot_reservation";
import * as _174 from "./clob/streaming";
import * as _175 from "./clob/tx";
import * as _176 from "./daemons/bridge/bridge";
import * as _177 from "./daemons/liquidation/liquidation";
import * as _178 from "./daemons/pricefeed/price_feed";
import * as _179 from "./delaymsg/block_message_ids";
import * as _180 from "./delaymsg/delayed_message";
import * as _181 from "./delaymsg/genesis";
import * as _182 from "./delaymsg/query";
import * as _183 from "./delaymsg/tx";
import * as _184 from "./epochs/epoch_info";
import * as _185 from "./epochs/genesis";
import * as _186 from "./epochs/query";
import * as _187 from "./feetiers/genesis";
import * as _188 from "./feetiers/params";
import * as _189 from "./feetiers/per_market_fee_discount";
import * as _190 from "./feetiers/query";
import * as _191 from "./feetiers/staking_tier";
import * as _192 from "./feetiers/tx";
import * as _193 from "./govplus/genesis";
import * as _194 from "./govplus/query";
import * as _195 from "./govplus/tx";
import * as _196 from "./indexer/btc/v1/events";
import * as _197 from "./indexer/events/events";
import * as _198 from "./indexer/indexer_manager/event";
import * as _199 from "./indexer/off_chain_updates/off_chain_updates";
import * as _200 from "./indexer/protocol/v1/clob";
import * as _201 from "./indexer/protocol/v1/perpetual";
import * as _202 from "./indexer/protocol/v1/subaccount";
import * as _203 from "./indexer/protocol/v1/vault";
import * as _204 from "./indexer/redis/redis_order";
import * as _205 from "./indexer/shared/removal_reason";
import * as _206 from "./indexer/socks/messages";
import * as _207 from "./indexer/spot/v1/events";
import * as _208 from "./listing/genesis";
import * as _209 from "./listing/params";
import * as _210 from "./listing/query";
import * as _211 from "./listing/tx";
import * as _212 from "./perpetuals/genesis";
import * as _213 from "./perpetuals/params";
import * as _214 from "./perpetuals/perpetual";
import * as _215 from "./perpetuals/query";
import * as _216 from "./perpetuals/tx";
import * as _217 from "./prices/genesis";
import * as _218 from "./prices/market_param";
import * as _219 from "./prices/market_price";
import * as _220 from "./prices/query";
import * as _221 from "./prices/streaming";
import * as _222 from "./prices/tx";
import * as _223 from "./ratelimit/capacity";
import * as _224 from "./ratelimit/genesis";
import * as _225 from "./ratelimit/limit_params";
import * as _226 from "./ratelimit/pending_send_packet";
import * as _227 from "./ratelimit/query";
import * as _228 from "./ratelimit/tx";
import * as _229 from "./revshare/genesis";
import * as _230 from "./revshare/params";
import * as _231 from "./revshare/query";
import * as _232 from "./revshare/revshare";
import * as _233 from "./revshare/tx";
import * as _234 from "./rewards/genesis";
import * as _235 from "./rewards/params";
import * as _236 from "./rewards/query";
import * as _237 from "./rewards/reward_share";
import * as _238 from "./rewards/tx";
import * as _239 from "./sending/genesis";
import * as _240 from "./sending/query";
import * as _241 from "./sending/transfer";
import * as _242 from "./sending/tx";
import * as _243 from "./stats/genesis";
import * as _244 from "./stats/params";
import * as _245 from "./stats/query";
import * as _246 from "./stats/stats";
import * as _247 from "./stats/tx";
import * as _248 from "./subaccounts/asset_position";
import * as _249 from "./subaccounts/genesis";
import * as _250 from "./subaccounts/leverage";
import * as _251 from "./subaccounts/perpetual_position";
import * as _252 from "./subaccounts/query";
import * as _253 from "./subaccounts/streaming";
import * as _254 from "./subaccounts/subaccount";
import * as _255 from "./subaccounts/tx";
import * as _256 from "./vault/genesis";
import * as _257 from "./vault/params";
import * as _258 from "./vault/query";
import * as _259 from "./vault/share";
import * as _260 from "./vault/tx";
import * as _261 from "./vault/vault";
import * as _262 from "./vest/genesis";
import * as _263 from "./vest/query";
import * as _264 from "./vest/tx";
import * as _265 from "./vest/vest_entry";
import * as _346 from "./accountplus/query.lcd";
import * as _347 from "./affiliates/query.lcd";
import * as _348 from "./assets/query.lcd";
import * as _349 from "./blocktime/query.lcd";
import * as _350 from "./bridge/query.lcd";
import * as _351 from "./btcbridge/btcbridge.lcd";
import * as _352 from "./clob/query.lcd";
import * as _353 from "./delaymsg/query.lcd";
import * as _354 from "./epochs/query.lcd";
import * as _355 from "./feetiers/query.lcd";
import * as _356 from "./listing/query.lcd";
import * as _357 from "./perpetuals/query.lcd";
import * as _358 from "./prices/query.lcd";
import * as _359 from "./ratelimit/query.lcd";
import * as _360 from "./revshare/query.lcd";
import * as _361 from "./rewards/query.lcd";
import * as _362 from "./stats/query.lcd";
import * as _363 from "./subaccounts/query.lcd";
import * as _364 from "./vault/query.lcd";
import * as _365 from "./vest/query.lcd";
import * as _366 from "./accountplus/query.rpc.Query";
import * as _367 from "./affiliates/query.rpc.Query";
import * as _368 from "./assets/query.rpc.Query";
import * as _369 from "./blocktime/query.rpc.Query";
import * as _370 from "./bridge/query.rpc.Query";
import * as _371 from "./btcbridge/btcbridge.rpc.Query";
import * as _372 from "./clob/query.rpc.Query";
import * as _373 from "./delaymsg/query.rpc.Query";
import * as _374 from "./epochs/query.rpc.Query";
import * as _375 from "./feetiers/query.rpc.Query";
import * as _376 from "./govplus/query.rpc.Query";
import * as _377 from "./listing/query.rpc.Query";
import * as _378 from "./perpetuals/query.rpc.Query";
import * as _379 from "./prices/query.rpc.Query";
import * as _380 from "./ratelimit/query.rpc.Query";
import * as _381 from "./revshare/query.rpc.Query";
import * as _382 from "./rewards/query.rpc.Query";
import * as _383 from "./sending/query.rpc.Query";
import * as _384 from "./stats/query.rpc.Query";
import * as _385 from "./subaccounts/query.rpc.Query";
import * as _386 from "./vault/query.rpc.Query";
import * as _387 from "./vest/query.rpc.Query";
import * as _388 from "./accountplus/tx.rpc.msg";
import * as _389 from "./affiliates/tx.rpc.msg";
import * as _390 from "./assets/tx.rpc.msg";
import * as _391 from "./blocktime/tx.rpc.msg";
import * as _392 from "./bridge/tx.rpc.msg";
import * as _393 from "./btcbridge/btcbridge.rpc.msg";
import * as _394 from "./clob/tx.rpc.msg";
import * as _395 from "./delaymsg/tx.rpc.msg";
import * as _396 from "./feetiers/tx.rpc.msg";
import * as _397 from "./govplus/tx.rpc.msg";
import * as _398 from "./listing/tx.rpc.msg";
import * as _399 from "./perpetuals/tx.rpc.msg";
import * as _400 from "./prices/tx.rpc.msg";
import * as _401 from "./ratelimit/tx.rpc.msg";
import * as _402 from "./revshare/tx.rpc.msg";
import * as _403 from "./rewards/tx.rpc.msg";
import * as _404 from "./sending/tx.rpc.msg";
import * as _405 from "./stats/tx.rpc.msg";
import * as _406 from "./subaccounts/tx.rpc.msg";
import * as _407 from "./vault/tx.rpc.msg";
import * as _408 from "./vest/tx.rpc.msg";
import * as _412 from "./lcd";
import * as _413 from "./rpc.query";
import * as _414 from "./rpc.tx";
export namespace dydxprotocol {
  export const accountplus = { ..._130,
    ..._131,
    ..._132,
    ..._133,
    ..._134,
    ..._135,
    ..._346,
    ..._366,
    ..._388
  };
  export const affiliates = { ..._136,
    ..._137,
    ..._138,
    ..._139,
    ..._347,
    ..._367,
    ..._389
  };
  export const assets = { ..._140,
    ..._141,
    ..._142,
    ..._143,
    ..._144,
    ..._348,
    ..._368,
    ..._390
  };
  export const blocktime = { ..._145,
    ..._146,
    ..._147,
    ..._148,
    ..._149,
    ..._349,
    ..._369,
    ..._391
  };
  export const bridge = { ..._150,
    ..._151,
    ..._152,
    ..._153,
    ..._154,
    ..._155,
    ..._350,
    ..._370,
    ..._392
  };
  export const btcbridge = { ..._156,
    ..._351,
    ..._371,
    ..._393
  };
  export const btcregistry = { ..._157
  };
  export const clob = { ..._158,
    ..._159,
    ..._160,
    ..._161,
    ..._162,
    ..._163,
    ..._164,
    ..._165,
    ..._166,
    ..._167,
    ..._168,
    ..._169,
    ..._170,
    ..._171,
    ..._172,
    ..._173,
    ..._174,
    ..._175,
    ..._352,
    ..._372,
    ..._394
  };
  export namespace daemons {
    export const bridge = { ..._176
    };
    export const liquidation = { ..._177
    };
    export const pricefeed = { ..._178
    };
  }
  export const delaymsg = { ..._179,
    ..._180,
    ..._181,
    ..._182,
    ..._183,
    ..._353,
    ..._373,
    ..._395
  };
  export const epochs = { ..._184,
    ..._185,
    ..._186,
    ..._354,
    ..._374
  };
  export const feetiers = { ..._187,
    ..._188,
    ..._189,
    ..._190,
    ..._191,
    ..._192,
    ..._355,
    ..._375,
    ..._396
  };
  export const govplus = { ..._193,
    ..._194,
    ..._195,
    ..._376,
    ..._397
  };
  export namespace indexer {
    export namespace btc {
      export const v1 = { ..._196
      };
    }
    export const events = { ..._197
    };
    export const indexer_manager = { ..._198
    };
    export const off_chain_updates = { ..._199
    };
    export namespace protocol {
      export const v1 = { ..._200,
        ..._201,
        ..._202,
        ..._203
      };
    }
    export const redis = { ..._204
    };
    export const shared = { ..._205
    };
    export const socks = { ..._206
    };
    export namespace spot {
      export const v1 = { ..._207
      };
    }
  }
  export const listing = { ..._208,
    ..._209,
    ..._210,
    ..._211,
    ..._356,
    ..._377,
    ..._398
  };
  export const perpetuals = { ..._212,
    ..._213,
    ..._214,
    ..._215,
    ..._216,
    ..._357,
    ..._378,
    ..._399
  };
  export const prices = { ..._217,
    ..._218,
    ..._219,
    ..._220,
    ..._221,
    ..._222,
    ..._358,
    ..._379,
    ..._400
  };
  export const ratelimit = { ..._223,
    ..._224,
    ..._225,
    ..._226,
    ..._227,
    ..._228,
    ..._359,
    ..._380,
    ..._401
  };
  export const revshare = { ..._229,
    ..._230,
    ..._231,
    ..._232,
    ..._233,
    ..._360,
    ..._381,
    ..._402
  };
  export const rewards = { ..._234,
    ..._235,
    ..._236,
    ..._237,
    ..._238,
    ..._361,
    ..._382,
    ..._403
  };
  export const sending = { ..._239,
    ..._240,
    ..._241,
    ..._242,
    ..._383,
    ..._404
  };
  export const stats = { ..._243,
    ..._244,
    ..._245,
    ..._246,
    ..._247,
    ..._362,
    ..._384,
    ..._405
  };
  export const subaccounts = { ..._248,
    ..._249,
    ..._250,
    ..._251,
    ..._252,
    ..._253,
    ..._254,
    ..._255,
    ..._363,
    ..._385,
    ..._406
  };
  export const vault = { ..._256,
    ..._257,
    ..._258,
    ..._259,
    ..._260,
    ..._261,
    ..._364,
    ..._386,
    ..._407
  };
  export const vest = { ..._262,
    ..._263,
    ..._264,
    ..._265,
    ..._365,
    ..._387,
    ..._408
  };
  export const ClientFactory = { ..._412,
    ..._413,
    ..._414
  };
}