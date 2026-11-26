import * as _274 from "./abci/types";
import * as _275 from "./crypto/keys";
import * as _276 from "./crypto/proof";
import * as _277 from "./libs/bits/types";
import * as _278 from "./p2p/types";
import * as _279 from "./types/block";
import * as _280 from "./types/evidence";
import * as _281 from "./types/params";
import * as _282 from "./types/types";
import * as _283 from "./types/validator";
import * as _284 from "./version/types";
export namespace tendermint {
  export const abci = { ..._274
  };
  export const crypto = { ..._275,
    ..._276
  };
  export namespace libs {
    export const bits = { ..._277
    };
  }
  export const p2p = { ..._278
  };
  export const types = { ..._279,
    ..._280,
    ..._281,
    ..._282,
    ..._283
  };
  export const version = { ..._284
  };
}