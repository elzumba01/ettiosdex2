import { useState, useEffect, useCallback } from "react";

// ============================================================
// SMART CONTRACTS SOLIDITY (mostrados en panel de código)
// ============================================================
const CONTRACTS_SOLIDITY = {
  EttiosDEXFactory: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./EttiosPair.sol";

contract EttiosDEXFactory {
    address public feeTo;
    address public feeToSetter;
    
    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;
    
    event PairCreated(address indexed token0, address indexed token1, address pair, uint);
    
    constructor(address _feeToSetter) {
        feeToSetter = _feeToSetter;
    }
    
    function allPairsLength() external view returns (uint) {
        return allPairs.length;
    }
    
    function createPair(address tokenA, address tokenB) external returns (address pair) {
        require(tokenA != tokenB, "ETTIOS_DEX: IDENTICAL_ADDRESSES");
        (address token0, address token1) = tokenA < tokenB 
            ? (tokenA, tokenB) : (tokenB, tokenA);
        require(token0 != address(0), "ETTIOS_DEX: ZERO_ADDRESS");
        require(getPair[token0][token1] == address(0), "ETTIOS_DEX: PAIR_EXISTS");
        
        bytes memory bytecode = type(EttiosPair).creationCode;
        bytes32 salt = keccak256(abi.encodePacked(token0, token1));
        assembly { pair := create2(0, add(bytecode, 32), mload(bytecode), salt) }
        
        EttiosPair(pair).initialize(token0, token1);
        getPair[token0][token1] = pair;
        getPair[token1][token0] = pair;
        allPairs.push(pair);
        
        emit PairCreated(token0, token1, pair, allPairs.length);
    }
    
    function setFeeTo(address _feeTo) external {
        require(msg.sender == feeToSetter, "FORBIDDEN");
        feeTo = _feeTo;
    }
}`,

  EttiosPair: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/utils/math/Math.sol";

contract EttiosPair is ERC20 {
    uint public constant MINIMUM_LIQUIDITY = 10**3;
    
    address public factory;
    address public token0;
    address public token1;
    
    uint112 private reserve0;
    uint112 private reserve1;
    uint32  private blockTimestampLast;
    
    uint public price0CumulativeLast;
    uint public price1CumulativeLast;
    uint public kLast;
    
    uint private unlocked = 1;
    modifier lock() {
        require(unlocked == 1, "ETTIOS_DEX: LOCKED");
        unlocked = 0; _; unlocked = 1;
    }
    
    event Mint(address indexed sender, uint amount0, uint amount1);
    event Burn(address indexed sender, uint amount0, uint amount1, address indexed to);
    event Swap(address indexed sender, uint amount0In, uint amount1In,
               uint amount0Out, uint amount1Out, address indexed to);
    event Sync(uint112 reserve0, uint112 reserve1);
    
    constructor() ERC20("Ettios LP Token", "ETTLP") {
        factory = msg.sender;
    }
    
    function initialize(address _token0, address _token1) external {
        require(msg.sender == factory, "FORBIDDEN");
        token0 = _token0;
        token1 = _token1;
    }
    
    function getReserves() public view returns (
        uint112 _reserve0, uint112 _reserve1, uint32 _blockTimestampLast
    ) {
        _reserve0 = reserve0;
        _reserve1 = reserve1;
        _blockTimestampLast = blockTimestampLast;
    }
    
    function swap(uint amount0Out, uint amount1Out, address to, bytes calldata data)
        external lock {
        require(amount0Out > 0 || amount1Out > 0, "INSUFFICIENT_OUTPUT");
        (uint112 _reserve0, uint112 _reserve1,) = getReserves();
        require(amount0Out < _reserve0 && amount1Out < _reserve1, "INSUFFICIENT_LIQUIDITY");
        
        if (amount0Out > 0) IERC20(token0).transfer(to, amount0Out);
        if (amount1Out > 0) IERC20(token1).transfer(to, amount1Out);
        
        uint balance0 = IERC20(token0).balanceOf(address(this));
        uint balance1 = IERC20(token1).balanceOf(address(this));
        uint amount0In = balance0 > _reserve0 - amount0Out ? balance0 - (_reserve0 - amount0Out) : 0;
        uint amount1In = balance1 > _reserve1 - amount1Out ? balance1 - (_reserve1 - amount1Out) : 0;
        
        require(amount0In > 0 || amount1In > 0, "INSUFFICIENT_INPUT");
        
        // Fee: 0.3%
        uint balance0Adjusted = balance0 * 1000 - amount0In * 3;
        uint balance1Adjusted = balance1 * 1000 - amount1In * 3;
        require(balance0Adjusted * balance1Adjusted >= uint(_reserve0) * uint(_reserve1) * 1000**2, "K");
        
        reserve0 = uint112(balance0);
        reserve1 = uint112(balance1);
        emit Swap(msg.sender, amount0In, amount1In, amount0Out, amount1Out, to);
    }
    
    function mint(address to) external lock returns (uint liquidity) {
        (uint112 _reserve0, uint112 _reserve1,) = getReserves();
        uint balance0 = IERC20(token0).balanceOf(address(this));
        uint balance1 = IERC20(token1).balanceOf(address(this));
        uint amount0 = balance0 - _reserve0;
        uint amount1 = balance1 - _reserve1;
        uint _totalSupply = totalSupply();
        
        if (_totalSupply == 0) {
            liquidity = Math.sqrt(amount0 * amount1) - MINIMUM_LIQUIDITY;
            _mint(address(0), MINIMUM_LIQUIDITY);
        } else {
            liquidity = Math.min(
                amount0 * _totalSupply / _reserve0,
                amount1 * _totalSupply / _reserve1
            );
        }
        require(liquidity > 0, "INSUFFICIENT_LIQUIDITY_MINTED");
        _mint(to, liquidity);
        reserve0 = uint112(balance0);
        reserve1 = uint112(balance1);
        emit Mint(msg.sender, amount0, amount1);
    }
    
    function burn(address to) external lock returns (uint amount0, uint amount1) {
        uint balance0 = IERC20(token0).balanceOf(address(this));
        uint balance1 = IERC20(token1).balanceOf(address(this));
        uint liquidity = balanceOf(address(this));
        uint _totalSupply = totalSupply();
        amount0 = liquidity * balance0 / _totalSupply;
        amount1 = liquidity * balance1 / _totalSupply;
        require(amount0 > 0 && amount1 > 0, "INSUFFICIENT_LIQUIDITY_BURNED");
        _burn(address(this), liquidity);
        IERC20(token0).transfer(to, amount0);
        IERC20(token1).transfer(to, amount1);
        reserve0 = uint112(IERC20(token0).balanceOf(address(this)));
        reserve1 = uint112(IERC20(token1).balanceOf(address(this)));
        emit Burn(msg.sender, amount0, amount1, to);
    }
}`,

  EttiosDEXRouter: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./EttiosPair.sol";
import "./EttiosDEXFactory.sol";

contract EttiosDEXRouter {
    address public immutable factory;
    address public immutable WETTIA; // Wrapped ETTIA
    
    modifier ensure(uint deadline) {
        require(deadline >= block.timestamp, "ETTIOS_ROUTER: EXPIRED");
        _;
    }
    
    constructor(address _factory, address _WETTIA) {
        factory = _factory;
        WETTIA = _WETTIA;
    }
    
    function swapExactTokensForTokens(
        uint amountIn, uint amountOutMin,
        address[] calldata path, address to, uint deadline
    ) external ensure(deadline) returns (uint[] memory amounts) {
        amounts = getAmountsOut(amountIn, path);
        require(amounts[amounts.length - 1] >= amountOutMin, "INSUFFICIENT_OUTPUT_AMOUNT");
        IERC20(path[0]).transferFrom(msg.sender, 
            EttiosDEXFactory(factory).getPair(path[0], path[1]), amounts[0]);
        _swap(amounts, path, to);
    }
    
    function addLiquidity(
        address tokenA, address tokenB,
        uint amountADesired, uint amountBDesired,
        uint amountAMin, uint amountBMin,
        address to, uint deadline
    ) external ensure(deadline) returns (uint amountA, uint amountB, uint liquidity) {
        address pair = EttiosDEXFactory(factory).getPair(tokenA, tokenB);
        if (pair == address(0)) {
            pair = EttiosDEXFactory(factory).createPair(tokenA, tokenB);
        }
        (amountA, amountB) = _addLiquidity(tokenA, tokenB, amountADesired, amountBDesired, amountAMin, amountBMin);
        IERC20(tokenA).transferFrom(msg.sender, pair, amountA);
        IERC20(tokenB).transferFrom(msg.sender, pair, amountB);
        liquidity = EttiosPair(pair).mint(to);
    }
    
    function removeLiquidity(
        address tokenA, address tokenB, uint liquidity,
        uint amountAMin, uint amountBMin,
        address to, uint deadline
    ) external ensure(deadline) returns (uint amountA, uint amountB) {
        address pair = EttiosDEXFactory(factory).getPair(tokenA, tokenB);
        EttiosPair(pair).transferFrom(msg.sender, pair, liquidity);
        (uint amount0, uint amount1) = EttiosPair(pair).burn(to);
        (amountA, amountB) = tokenA < tokenB ? (amount0, amount1) : (amount1, amount0);
        require(amountA >= amountAMin, "INSUFFICIENT_A_AMOUNT");
        require(amountB >= amountBMin, "INSUFFICIENT_B_AMOUNT");
    }
    
    function getAmountOut(uint amountIn, uint reserveIn, uint reserveOut)
        public pure returns (uint amountOut) {
        uint amountInWithFee = amountIn * 997;
        uint numerator = amountInWithFee * reserveOut;
        uint denominator = reserveIn * 1000 + amountInWithFee;
        amountOut = numerator / denominator;
    }
    
    function getAmountsOut(uint amountIn, address[] memory path)
        public view returns (uint[] memory amounts) {
        amounts = new uint[](path.length);
        amounts[0] = amountIn;
        for (uint i; i < path.length - 1; i++) {
            address pair = EttiosDEXFactory(factory).getPair(path[i], path[i+1]);
            (uint112 r0, uint112 r1,) = EttiosPair(pair).getReserves();
            (uint rIn, uint rOut) = path[i] < path[i+1] ? (r0, r1) : (r1, r0);
            amounts[i+1] = getAmountOut(amounts[i], rIn, rOut);
        }
    }
    
    function _swap(uint[] memory amounts, address[] memory path, address _to) internal {
        for (uint i; i < path.length - 1; i++) {
            (address input, address output) = (path[i], path[i+1]);
            address pair = EttiosDEXFactory(factory).getPair(input, output);
            uint amountOut = amounts[i + 1];
            (uint amount0Out, uint amount1Out) = input < output
                ? (uint(0), amountOut) : (amountOut, uint(0));
            address to = i < path.length - 2
                ? EttiosDEXFactory(factory).getPair(output, path[i+2]) : _to;
            EttiosPair(pair).swap(amount0Out, amount1Out, to, new bytes(0));
        }
    }
    
    function _addLiquidity(
        address tokenA, address tokenB,
        uint amountADesired, uint amountBDesired,
        uint amountAMin, uint amountBMin
    ) internal view returns (uint amountA, uint amountB) {
        address pair = EttiosDEXFactory(factory).getPair(tokenA, tokenB);
        (uint112 r0, uint112 r1,) = EttiosPair(pair).getReserves();
        if (r0 == 0 && r1 == 0) return (amountADesired, amountBDesired);
        (uint rA, uint rB) = tokenA < tokenB ? (r0, r1) : (r1, r0);
        uint amountBOptimal = amountADesired * rB / rA;
        if (amountBOptimal <= amountBDesired) {
            require(amountBOptimal >= amountBMin, "INSUFFICIENT_B_AMOUNT");
            return (amountADesired, amountBOptimal);
        } else {
            uint amountAOptimal = amountBDesired * rA / rB;
            require(amountAOptimal >= amountAMin, "INSUFFICIENT_A_AMOUNT");
            return (amountAOptimal, amountBDesired);
        }
    }
}`
};

// ============================================================
// TOKEN CONFIG — Ettios Blockchain (Chain ID: 2237)
// ============================================================
const ETTIOS_CHAIN = {
  chainId: "0x8BD",   // 2237 hex
  chainName: "Ettios Blockchain",
  nativeCurrency: { name: "ETTIA", symbol: "ETTIA", decimals: 18 },
  rpcUrls: ["https://rpc.ettiosblockchain.io"],
  blockExplorerUrls: ["https://scan.ettiosblockchain.io"],
};

const TOKENS = {
  ETTIA: { symbol: "ETTIA", name: "Ettios Native", decimals: 18, address: "native", color: "#00e5a0", logo: "Ξ" },
  USDT:  { symbol: "USDT",  name: "Tether USD",    decimals: 6,  address: "0xUSDT_ETTIOS_ADDRESS", color: "#26a17b", logo: "₮" },
  USDC:  { symbol: "USDC",  name: "USD Coin",       decimals: 6,  address: "0xUSDC_ETTIOS_ADDRESS", color: "#2775ca", logo: "◎" },
};

const PAIRS = [
  { from: "ETTIA", to: "USDT",  rate: 0.142, liquidity: "842,500", volume24h: "124,300" },
  { from: "ETTIA", to: "USDC",  rate: 0.142, liquidity: "615,200", volume24h: "98,700"  },
  { from: "USDT",  to: "USDC",  rate: 1.0002, liquidity: "2,100,000", volume24h: "580,000" },
];

// ============================================================
// HELPERS
// ============================================================
function formatNum(n, dec = 4) {
  if (!n || isNaN(n)) return "0";
  return parseFloat(n).toLocaleString("en-US", { maximumFractionDigits: dec });
}

function getRate(from, to) {
  const p = PAIRS.find(p => (p.from === from && p.to === to));
  if (p) return p.rate;
  const r = PAIRS.find(p => (p.from === to && p.to === from));
  if (r) return 1 / r.rate;
  return 1;
}

function getPair(a, b) {
  return PAIRS.find(p => (p.from === a && p.to === b) || (p.from === b && p.to === a));
}

// ============================================================
// MAIN COMPONENT
// ============================================================
export default function EttiosDEX() {
  const [tab, setTab] = useState("swap");
  const [connected, setConnected] = useState(false);
  const [account, setAccount] = useState("");
  const [chainOk, setChainOk] = useState(false);
  const [txStatus, setTxStatus] = useState(null);
  const [showContracts, setShowContracts] = useState(false);
  const [activeContract, setActiveContract] = useState("EttiosDEXFactory");

  // Swap state
  const [fromToken, setFromToken] = useState("ETTIA");
  const [toToken, setToToken]     = useState("USDT");
  const [fromAmt, setFromAmt]     = useState("");
  const [toAmt, setToAmt]         = useState("");
  const [slippage, setSlippage]   = useState("0.5");
  const [priceImpact, setPriceImpact] = useState("0.12");

  // Liquidity state
  const [liqA, setLiqA] = useState("ETTIA");
  const [liqB, setLiqB] = useState("USDT");
  const [liqAmtA, setLiqAmtA] = useState("");
  const [liqAmtB, setLiqAmtB] = useState("");

  // Balances (mock)
  const [balances] = useState({ ETTIA: "1,245.80", USDT: "320.00", USDC: "150.00" });

  // ---- Wallet connection ----
  const connectWallet = useCallback(async () => {
    if (!window.ethereum) {
      setTxStatus({ type: "error", msg: "MetaMask no detectado. Instalalo en metamask.io" });
      return;
    }
    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      setAccount(accounts[0]);
      setConnected(true);
      // Switch to Ettios chain
      try {
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: ETTIOS_CHAIN.chainId }],
        });
        setChainOk(true);
      } catch (switchErr) {
        if (switchErr.code === 4902) {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [ETTIOS_CHAIN],
          });
          setChainOk(true);
        }
      }
    } catch (e) {
      setTxStatus({ type: "error", msg: "Conexión rechazada" });
    }
  }, []);

  // ---- Swap calc ----
  const handleFromAmt = (v) => {
    setFromAmt(v);
    const rate = getRate(fromToken, toToken);
    setToAmt(v ? formatNum(parseFloat(v) * rate) : "");
    setPriceImpact(v ? (Math.min(parseFloat(v) * 0.001, 5)).toFixed(2) : "0.12");
  };

  const handleToAmt = (v) => {
    setToAmt(v);
    const rate = getRate(toToken, fromToken);
    setFromAmt(v ? formatNum(parseFloat(v) * rate) : "");
  };

  const flipTokens = () => {
    setFromToken(toToken);
    setToToken(fromToken);
    setFromAmt(toAmt);
    setToAmt(fromAmt);
  };

  // ---- Swap execute (mock) ----
  const executeSwap = async () => {
    if (!connected) { connectWallet(); return; }
    if (!fromAmt || parseFloat(fromAmt) <= 0) {
      setTxStatus({ type: "error", msg: "Ingresá un monto válido" });
      return;
    }
    setTxStatus({ type: "loading", msg: "Enviando transacción..." });
    await new Promise(r => setTimeout(r, 1800));
    setTxStatus({ type: "success", msg: `Swap de ${fromAmt} ${fromToken} → ${toAmt} ${toToken} ejecutado. Ver en scan.ettiosblockchain.io` });
    setFromAmt(""); setToAmt("");
  };

  // ---- Add liquidity (mock) ----
  const addLiquidity = async () => {
    if (!connected) { connectWallet(); return; }
    if (!liqAmtA || !liqAmtB) {
      setTxStatus({ type: "error", msg: "Ingresá ambos montos" }); return;
    }
    setTxStatus({ type: "loading", msg: "Agregando liquidez..." });
    await new Promise(r => setTimeout(r, 2000));
    setTxStatus({ type: "success", msg: `Liquidez agregada al pool ${liqA}/${liqB}. LP tokens emitidos.` });
    setLiqAmtA(""); setLiqAmtB("");
  };

  const handleLiqAmtA = (v) => {
    setLiqAmtA(v);
    const rate = getRate(liqA, liqB);
    setLiqAmtB(v ? formatNum(parseFloat(v) * rate) : "");
  };

  // ---- Dismiss status ----
  useEffect(() => {
    if (txStatus?.type === "success") {
      const t = setTimeout(() => setTxStatus(null), 6000);
      return () => clearTimeout(t);
    }
  }, [txStatus]);

  const pair = getPair(fromToken, toToken);
  const tokenList = Object.keys(TOKENS);

  return (
    <div style={{
      minHeight: "100vh",
      background: "#080c14",
      fontFamily: "'DM Mono', 'Fira Code', monospace",
      color: "#e8f0fe",
      position: "relative",
      overflow: "hidden",
    }}>
      {/* Background grid */}
      <div style={{
        position: "fixed", inset: 0, zIndex: 0,
        backgroundImage: `
          linear-gradient(rgba(0,229,160,0.03) 1px, transparent 1px),
          linear-gradient(90deg, rgba(0,229,160,0.03) 1px, transparent 1px)
        `,
        backgroundSize: "40px 40px",
        pointerEvents: "none",
      }} />
      {/* Glow */}
      <div style={{
        position: "fixed", top: "-200px", left: "50%", transform: "translateX(-50%)",
        width: "600px", height: "400px",
        background: "radial-gradient(ellipse, rgba(0,229,160,0.08) 0%, transparent 70%)",
        pointerEvents: "none", zIndex: 0,
      }} />

      {/* ===== HEADER ===== */}
      <header style={{
        position: "relative", zIndex: 10,
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "16px 24px",
        borderBottom: "1px solid rgba(0,229,160,0.12)",
        background: "rgba(8,12,20,0.85)",
        backdropFilter: "blur(12px)",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: 38, height: 38, borderRadius: "10px",
            background: "linear-gradient(135deg, #00e5a0, #0070f3)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "18px", fontWeight: 900,
          }}>E</div>
          <div>
            <div style={{ fontSize: "16px", fontWeight: 700, letterSpacing: "0.05em", color: "#00e5a0" }}>
              ETTIOS DEX
            </div>
            <div style={{ fontSize: "10px", color: "#5a7a9a", letterSpacing: "0.08em" }}>
              CHAIN ID: 2237 · EVM
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          {/* Chain indicator */}
          {connected && (
            <div style={{
              display: "flex", alignItems: "center", gap: "6px",
              padding: "6px 12px", borderRadius: "20px",
              background: chainOk ? "rgba(0,229,160,0.1)" : "rgba(255,80,80,0.1)",
              border: `1px solid ${chainOk ? "rgba(0,229,160,0.3)" : "rgba(255,80,80,0.3)"}`,
              fontSize: "11px", color: chainOk ? "#00e5a0" : "#ff5050",
            }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%",
                background: chainOk ? "#00e5a0" : "#ff5050",
                boxShadow: chainOk ? "0 0 6px #00e5a0" : "0 0 6px #ff5050",
                display: "inline-block" }} />
              {chainOk ? "Ettios Blockchain" : "Red incorrecta"}
            </div>
          )}

          <button onClick={() => setShowContracts(!showContracts)} style={{
            padding: "7px 14px", borderRadius: "8px", cursor: "pointer",
            background: "rgba(0,112,243,0.15)", border: "1px solid rgba(0,112,243,0.3)",
            color: "#6ab0ff", fontSize: "11px", letterSpacing: "0.06em",
          }}>
            {"</"} CONTRATOS
          </button>

          <button onClick={connectWallet} style={{
            padding: "8px 18px", borderRadius: "10px", cursor: "pointer",
            background: connected ? "rgba(0,229,160,0.12)" : "linear-gradient(135deg, #00e5a0, #00b87a)",
            border: connected ? "1px solid rgba(0,229,160,0.4)" : "none",
            color: connected ? "#00e5a0" : "#080c14",
            fontSize: "12px", fontWeight: 700, letterSpacing: "0.06em",
          }}>
            {connected
              ? `${account.slice(0,6)}...${account.slice(-4)}`
              : "CONECTAR WALLET"}
          </button>
        </div>
      </header>

      {/* ===== CONTRACTS PANEL ===== */}
      {showContracts && (
        <div style={{
          position: "fixed", top: 0, right: 0, bottom: 0, width: "min(700px, 95vw)",
          background: "#0b1120", zIndex: 100,
          borderLeft: "1px solid rgba(0,229,160,0.15)",
          display: "flex", flexDirection: "column",
          boxShadow: "-20px 0 60px rgba(0,0,0,0.6)",
        }}>
          <div style={{
            padding: "16px 20px",
            borderBottom: "1px solid rgba(0,229,160,0.12)",
            display: "flex", alignItems: "center", justifyContent: "space-between",
          }}>
            <div style={{ fontSize: "13px", color: "#00e5a0", fontWeight: 700, letterSpacing: "0.08em" }}>
              SMART CONTRACTS · SOLIDITY ^0.8.20
            </div>
            <button onClick={() => setShowContracts(false)} style={{
              background: "none", border: "none", color: "#5a7a9a",
              fontSize: "20px", cursor: "pointer", lineHeight: 1,
            }}>✕</button>
          </div>
          <div style={{ display: "flex", borderBottom: "1px solid rgba(0,229,160,0.1)" }}>
            {Object.keys(CONTRACTS_SOLIDITY).map(name => (
              <button key={name} onClick={() => setActiveContract(name)} style={{
                flex: 1, padding: "10px 6px", fontSize: "10px", cursor: "pointer",
                background: activeContract === name ? "rgba(0,229,160,0.08)" : "transparent",
                border: "none",
                borderBottom: activeContract === name ? "2px solid #00e5a0" : "2px solid transparent",
                color: activeContract === name ? "#00e5a0" : "#5a7a9a",
                letterSpacing: "0.04em",
              }}>{name}</button>
            ))}
          </div>
          <pre style={{
            flex: 1, overflow: "auto", margin: 0, padding: "20px",
            fontSize: "11px", lineHeight: "1.7",
            color: "#a8c8f0",
            background: "transparent",
          }}>
            {CONTRACTS_SOLIDITY[activeContract]}
          </pre>
          <div style={{
            padding: "12px 20px",
            borderTop: "1px solid rgba(0,229,160,0.1)",
            fontSize: "10px", color: "#3a5a7a",
            display: "flex", justifyContent: "space-between",
          }}>
            <span>Deploy en Hardhat/Foundry → RPC: rpc.ettiosblockchain.io</span>
            <span>Chain ID: 2237</span>
          </div>
        </div>
      )}

      {/* ===== TX STATUS ===== */}
      {txStatus && (
        <div style={{
          position: "fixed", top: 80, right: 24, zIndex: 200,
          maxWidth: 360, padding: "14px 18px", borderRadius: "12px",
          background: txStatus.type === "error" ? "rgba(255,60,60,0.15)"
            : txStatus.type === "success" ? "rgba(0,229,160,0.12)"
            : "rgba(0,112,243,0.12)",
          border: `1px solid ${txStatus.type === "error" ? "rgba(255,60,60,0.4)"
            : txStatus.type === "success" ? "rgba(0,229,160,0.4)"
            : "rgba(0,112,243,0.4)"}`,
          color: txStatus.type === "error" ? "#ff6060"
            : txStatus.type === "success" ? "#00e5a0" : "#6ab0ff",
          fontSize: "12px", lineHeight: "1.5",
          backdropFilter: "blur(12px)",
          display: "flex", gap: "10px", alignItems: "flex-start",
        }}>
          <span style={{ fontSize: "16px", marginTop: 1 }}>
            {txStatus.type === "loading" ? "⟳" : txStatus.type === "success" ? "✓" : "✕"}
          </span>
          <span>{txStatus.msg}</span>
        </div>
      )}

      {/* ===== STATS BAR ===== */}
      <div style={{
        position: "relative", zIndex: 5,
        display: "flex", gap: "0",
        borderBottom: "1px solid rgba(0,229,160,0.08)",
        overflowX: "auto",
      }}>
        {PAIRS.map((p, i) => (
          <div key={i} style={{
            flex: "0 0 auto",
            padding: "10px 24px",
            borderRight: "1px solid rgba(0,229,160,0.08)",
            display: "flex", flexDirection: "column", gap: "2px",
          }}>
            <div style={{ fontSize: "10px", color: "#3a5a7a", letterSpacing: "0.06em" }}>
              {p.from}/{p.to}
            </div>
            <div style={{ fontSize: "14px", fontWeight: 700, color: "#e8f0fe" }}>
              {p.rate < 1 ? `$${p.rate.toFixed(4)}` : `${p.rate.toFixed(4)}`}
            </div>
            <div style={{ fontSize: "9px", color: "#00e5a0" }}>
              VOL 24H: ${p.volume24h}
            </div>
          </div>
        ))}
        <div style={{ flex: 1, padding: "10px 24px", display: "flex", alignItems: "center" }}>
          <div style={{ fontSize: "10px", color: "#3a5a7a" }}>
            TVL TOTAL: <span style={{ color: "#6ab0ff" }}>$3,557,700</span>
          </div>
        </div>
      </div>

      {/* ===== MAIN ===== */}
      <main style={{
        position: "relative", zIndex: 5,
        display: "flex", justifyContent: "center",
        padding: "32px 16px 60px",
        gap: "24px", flexWrap: "wrap", alignItems: "flex-start",
      }}>
        {/* ---- DEX CARD ---- */}
        <div style={{
          width: "100%", maxWidth: "440px",
          background: "rgba(12,18,32,0.95)",
          border: "1px solid rgba(0,229,160,0.15)",
          borderRadius: "20px",
          backdropFilter: "blur(20px)",
          overflow: "hidden",
          boxShadow: "0 24px 80px rgba(0,0,0,0.5), 0 0 0 1px rgba(0,229,160,0.05) inset",
        }}>
          {/* Tabs */}
          <div style={{ display: "flex", borderBottom: "1px solid rgba(0,229,160,0.1)" }}>
            {["swap", "liquidity", "pools"].map(t => (
              <button key={t} onClick={() => setTab(t)} style={{
                flex: 1, padding: "16px 8px", cursor: "pointer",
                background: tab === t ? "rgba(0,229,160,0.06)" : "transparent",
                border: "none",
                borderBottom: tab === t ? "2px solid #00e5a0" : "2px solid transparent",
                color: tab === t ? "#00e5a0" : "#3a5a7a",
                fontSize: "11px", fontWeight: 700, letterSpacing: "0.1em",
                textTransform: "uppercase",
              }}>{t}</button>
            ))}
          </div>

          <div style={{ padding: "24px" }}>

            {/* ======== SWAP TAB ======== */}
            {tab === "swap" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {/* Slippage */}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px", alignItems: "center" }}>
                  <span style={{ fontSize: "10px", color: "#3a5a7a" }}>SLIPPAGE:</span>
                  {["0.1","0.5","1.0"].map(s => (
                    <button key={s} onClick={() => setSlippage(s)} style={{
                      padding: "3px 8px", borderRadius: "6px", cursor: "pointer", fontSize: "10px",
                      background: slippage === s ? "rgba(0,229,160,0.2)" : "rgba(255,255,255,0.04)",
                      border: slippage === s ? "1px solid rgba(0,229,160,0.5)" : "1px solid rgba(255,255,255,0.06)",
                      color: slippage === s ? "#00e5a0" : "#5a7a9a",
                    }}>{s}%</button>
                  ))}
                </div>

                {/* FROM */}
                <TokenInput
                  label="DE"
                  token={fromToken}
                  amount={fromAmt}
                  balance={balances[fromToken]}
                  tokens={tokenList.filter(t => t !== toToken)}
                  onTokenChange={t => { setFromToken(t); setFromAmt(""); setToAmt(""); }}
                  onAmountChange={handleFromAmt}
                />

                {/* FLIP */}
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <button onClick={flipTokens} style={{
                    width: 36, height: 36, borderRadius: "50%", cursor: "pointer",
                    background: "rgba(0,229,160,0.1)",
                    border: "1px solid rgba(0,229,160,0.25)",
                    color: "#00e5a0", fontSize: "18px",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    transition: "transform 0.2s",
                  }}
                  onMouseEnter={e => e.currentTarget.style.transform = "rotate(180deg)"}
                  onMouseLeave={e => e.currentTarget.style.transform = "rotate(0deg)"}
                  >⇅</button>
                </div>

                {/* TO */}
                <TokenInput
                  label="A"
                  token={toToken}
                  amount={toAmt}
                  balance={balances[toToken]}
                  tokens={tokenList.filter(t => t !== fromToken)}
                  onTokenChange={t => { setToToken(t); setFromAmt(""); setToAmt(""); }}
                  onAmountChange={handleToAmt}
                />

                {/* Rate info */}
                {fromAmt && toAmt && (
                  <div style={{
                    padding: "12px 16px", borderRadius: "12px",
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.06)",
                    display: "flex", flexDirection: "column", gap: "6px",
                  }}>
                    {[
                      ["Tasa", `1 ${fromToken} = ${formatNum(getRate(fromToken, toToken))} ${toToken}`],
                      ["Impacto precio", `${priceImpact}%`],
                      ["Fee LP", "0.30%"],
                      ["Mín. recibido", `${formatNum(parseFloat(toAmt||0) * (1 - parseFloat(slippage)/100))} ${toToken}`],
                      ["Ruta", `${fromToken} → ${toToken}`],
                    ].map(([k, v]) => (
                      <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
                        <span style={{ color: "#3a5a7a" }}>{k}</span>
                        <span style={{ color: parseFloat(priceImpact) > 3 && k === "Impacto precio" ? "#ff9040" : "#a8c8f0" }}>{v}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Swap button */}
                <button onClick={executeSwap} style={{
                  padding: "16px", borderRadius: "14px", cursor: "pointer",
                  background: !fromAmt
                    ? "rgba(0,229,160,0.08)"
                    : "linear-gradient(135deg, #00e5a0 0%, #0070f3 100%)",
                  border: "none",
                  color: !fromAmt ? "#3a5a7a" : "#080c14",
                  fontSize: "14px", fontWeight: 900, letterSpacing: "0.08em",
                  transition: "opacity 0.2s",
                }}>
                  {!connected ? "CONECTAR WALLET" : !fromAmt ? "INGRESAR MONTO" : `SWAP ${fromToken} → ${toToken}`}
                </button>
              </div>
            )}

            {/* ======== LIQUIDITY TAB ======== */}
            {tab === "liquidity" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div style={{ fontSize: "12px", color: "#5a7a9a", lineHeight: 1.6 }}>
                  Provee liquidez al pool y recibí <span style={{ color: "#00e5a0" }}>LP tokens</span> + 0.3% de cada swap.
                </div>

                <TokenInput
                  label="TOKEN A"
                  token={liqA}
                  amount={liqAmtA}
                  balance={balances[liqA]}
                  tokens={tokenList.filter(t => t !== liqB)}
                  onTokenChange={t => { setLiqA(t); setLiqAmtA(""); setLiqAmtB(""); }}
                  onAmountChange={handleLiqAmtA}
                />

                <div style={{ textAlign: "center", color: "#3a5a7a", fontSize: "20px" }}>+</div>

                <TokenInput
                  label="TOKEN B"
                  token={liqB}
                  amount={liqAmtB}
                  balance={balances[liqB]}
                  tokens={tokenList.filter(t => t !== liqA)}
                  onTokenChange={t => { setLiqB(t); setLiqAmtA(""); setLiqAmtB(""); }}
                  onAmountChange={v => setLiqAmtB(v)}
                />

                {liqAmtA && liqAmtB && (
                  <div style={{
                    padding: "12px 16px", borderRadius: "12px",
                    background: "rgba(0,229,160,0.05)",
                    border: "1px solid rgba(0,229,160,0.15)",
                    fontSize: "11px",
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                      <span style={{ color: "#3a5a7a" }}>Tu participación del pool</span>
                      <span style={{ color: "#00e5a0" }}>~0.04%</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ color: "#3a5a7a" }}>LP tokens a recibir</span>
                      <span style={{ color: "#a8c8f0" }}>~{formatNum(Math.sqrt(parseFloat(liqAmtA) * parseFloat(liqAmtB)), 2)} ETTLP</span>
                    </div>
                  </div>
                )}

                <button onClick={addLiquidity} style={{
                  padding: "16px", borderRadius: "14px", cursor: "pointer",
                  background: !liqAmtA || !liqAmtB
                    ? "rgba(0,229,160,0.08)"
                    : "linear-gradient(135deg, #00e5a0 0%, #0070f3 100%)",
                  border: "none",
                  color: !liqAmtA || !liqAmtB ? "#3a5a7a" : "#080c14",
                  fontSize: "14px", fontWeight: 900, letterSpacing: "0.08em",
                }}>
                  {!connected ? "CONECTAR WALLET" : "AGREGAR LIQUIDEZ"}
                </button>
              </div>
            )}

            {/* ======== POOLS TAB ======== */}
            {tab === "pools" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                <div style={{ fontSize: "10px", color: "#3a5a7a", letterSpacing: "0.08em", marginBottom: 4 }}>
                  POOLS ACTIVOS · ETTIOS BLOCKCHAIN
                </div>
                {PAIRS.map((p, i) => (
                  <div key={i} style={{
                    padding: "16px", borderRadius: "14px",
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid rgba(255,255,255,0.07)",
                    display: "flex", flexDirection: "column", gap: "10px",
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                        <span style={{
                          padding: "4px 8px", borderRadius: "8px",
                          background: `rgba(${TOKENS[p.from].color.replace("#","").match(/.{2}/g).map(h=>parseInt(h,16)).join(",")},0.15)`,
                          fontSize: "11px", fontWeight: 700, color: TOKENS[p.from].color,
                        }}>{p.from}</span>
                        <span style={{ color: "#3a5a7a" }}>/</span>
                        <span style={{
                          padding: "4px 8px", borderRadius: "8px",
                          background: `rgba(${TOKENS[p.to].color.replace("#","").match(/.{2}/g).map(h=>parseInt(h,16)).join(",")},0.15)`,
                          fontSize: "11px", fontWeight: 700, color: TOKENS[p.to].color,
                        }}>{p.to}</span>
                      </div>
                      <span style={{ fontSize: "10px", color: "#00e5a0", background: "rgba(0,229,160,0.1)", padding: "3px 8px", borderRadius: "6px" }}>
                        0.3% FEE
                      </span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px" }}>
                      <div>
                        <div style={{ color: "#3a5a7a", marginBottom: 2 }}>TVL</div>
                        <div style={{ color: "#e8f0fe", fontWeight: 700 }}>${p.liquidity}</div>
                      </div>
                      <div>
                        <div style={{ color: "#3a5a7a", marginBottom: 2 }}>VOL 24H</div>
                        <div style={{ color: "#e8f0fe", fontWeight: 700 }}>${p.volume24h}</div>
                      </div>
                      <div>
                        <div style={{ color: "#3a5a7a", marginBottom: 2 }}>APR EST.</div>
                        <div style={{ color: "#00e5a0", fontWeight: 700 }}>
                          {(parseFloat(p.volume24h.replace(",","")) * 365 * 0.003 / parseFloat(p.liquidity.replace(",","")) * 100).toFixed(1)}%
                        </div>
                      </div>
                    </div>
                    <button onClick={() => { setTab("liquidity"); setLiqA(p.from); setLiqB(p.to); }} style={{
                      padding: "8px", borderRadius: "10px", cursor: "pointer",
                      background: "rgba(0,229,160,0.08)", border: "1px solid rgba(0,229,160,0.2)",
                      color: "#00e5a0", fontSize: "11px", letterSpacing: "0.06em",
                    }}>
                      + AGREGAR LIQUIDEZ
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ---- SIDE INFO ---- */}
        <div style={{
          width: "100%", maxWidth: "280px",
          display: "flex", flexDirection: "column", gap: "16px",
        }}>
          {/* Wallets */}
          <SideCard title="TUS BALANCES" show={connected}>
            {connected ? (
              Object.entries(TOKENS).map(([sym, tok]) => (
                <div key={sym} style={{
                  display: "flex", justifyContent: "space-between",
                  padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.04)",
                  fontSize: "12px",
                }}>
                  <span style={{ color: tok.color }}>{tok.logo} {sym}</span>
                  <span style={{ color: "#a8c8f0" }}>{balances[sym]}</span>
                </div>
              ))
            ) : (
              <div style={{ fontSize: "11px", color: "#3a5a7a", textAlign: "center", padding: "12px 0" }}>
                Conectá tu wallet para ver balances
              </div>
            )}
          </SideCard>

          {/* Network */}
          <SideCard title="RED · ETTIOS BLOCKCHAIN">
            {[
              ["Chain ID", "2237"],
              ["Token nativo", "ETTIA"],
              ["RPC", "rpc.ettiosblockchain.io"],
              ["Explorer", "scan.ettiosblockchain.io"],
              ["Compatibilidad", "EVM / ERC-20"],
              ["USDT contract", "0xUSDT..."],
              ["USDC contract", "0xUSDC..."],
            ].map(([k, v]) => (
              <div key={k} style={{
                display: "flex", justifyContent: "space-between",
                padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.04)",
                fontSize: "11px",
              }}>
                <span style={{ color: "#3a5a7a" }}>{k}</span>
                <span style={{ color: "#6ab0ff" }}>{v}</span>
              </div>
            ))}
          </SideCard>

          {/* Deploy note */}
          <SideCard title="DEPLOY · INSTRUCCIONES">
            <div style={{ fontSize: "10px", color: "#5a7a9a", lineHeight: 1.8 }}>
              1. Compilar con <span style={{ color: "#00e5a0" }}>Hardhat</span> o Foundry<br/>
              2. Deploy <span style={{ color: "#00e5a0" }}>EttiosDEXFactory</span><br/>
              3. Deploy <span style={{ color: "#00e5a0" }}>WETTIA</span> (Wrapped)<br/>
              4. Deploy <span style={{ color: "#00e5a0" }}>EttiosDEXRouter</span><br/>
              5. <span style={{ color: "#00e5a0" }}>createPair</span>(USDT, USDC)<br/>
              6. <span style={{ color: "#00e5a0" }}>createPair</span>(ETTIA, USDT)<br/>
              7. Proveer liquidez inicial<br/>
              8. Actualizar addresses en UI
            </div>
          </SideCard>
        </div>
      </main>

      {/* Footer */}
      <div style={{
        position: "relative", zIndex: 5, textAlign: "center",
        padding: "16px", fontSize: "10px", color: "#2a3a4a",
        borderTop: "1px solid rgba(0,229,160,0.06)",
        letterSpacing: "0.06em",
      }}>
        ETTIOS DEX · ETTIOS BLOCKCHAIN · CHAIN ID 2237 · EVM COMPATIBLE ·
        <a href="https://scan.ettiosblockchain.io" target="_blank" rel="noreferrer"
          style={{ color: "#00e5a0", textDecoration: "none", marginLeft: 6 }}>
          scan.ettiosblockchain.io
        </a>
      </div>
    </div>
  );
}

// ============================================================
// TOKEN INPUT COMPONENT
// ============================================================
function TokenInput({ label, token, amount, balance, tokens, onTokenChange, onAmountChange }) {
  return (
    <div style={{
      padding: "16px", borderRadius: "14px",
      background: "rgba(255,255,255,0.03)",
      border: "1px solid rgba(255,255,255,0.07)",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "10px" }}>
        <span style={{ fontSize: "10px", color: "#3a5a7a", letterSpacing: "0.08em" }}>{label}</span>
        <span style={{ fontSize: "10px", color: "#3a5a7a" }}>
          BAL: <span style={{ color: "#6ab0ff" }}>{balance}</span>
        </span>
      </div>
      <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
        <input
          type="number"
          placeholder="0.00"
          value={amount}
          onChange={e => onAmountChange(e.target.value)}
          style={{
            flex: 1, background: "transparent", border: "none", outline: "none",
            fontSize: "22px", fontWeight: 700, color: "#e8f0fe",
            fontFamily: "'DM Mono', monospace",
          }}
        />
        <select
          value={token}
          onChange={e => onTokenChange(e.target.value)}
          style={{
            padding: "8px 12px", borderRadius: "10px", cursor: "pointer",
            background: "rgba(0,229,160,0.1)",
            border: "1px solid rgba(0,229,160,0.25)",
            color: "#00e5a0", fontSize: "13px", fontWeight: 700,
            fontFamily: "'DM Mono', monospace",
            outline: "none",
          }}
        >
          {tokens.map(t => (
            <option key={t} value={t} style={{ background: "#0b1120" }}>{t}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

// ============================================================
// SIDE CARD COMPONENT
// ============================================================
function SideCard({ title, children }) {
  return (
    <div style={{
      padding: "16px",
      background: "rgba(12,18,32,0.95)",
      border: "1px solid rgba(0,229,160,0.1)",
      borderRadius: "16px",
      backdropFilter: "blur(12px)",
    }}>
      <div style={{
        fontSize: "10px", color: "#3a5a7a",
        letterSpacing: "0.1em", marginBottom: "12px",
        borderBottom: "1px solid rgba(0,229,160,0.08)",
        paddingBottom: "8px",
      }}>{title}</div>
      {children}
    </div>
  );
}
