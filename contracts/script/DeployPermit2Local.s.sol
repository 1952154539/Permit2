// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "forge-std/Script.sol";
import "../src/MyToken.sol";
import "../src/TokenBankPermit2.sol";
import {Permit2} from "lib/permit2/src/Permit2.sol";

/**
 * @title DeployPermit2Local
 * @dev Deploy all contracts for local development (Anvil/Hardhat)
 *
 * Usage:
 *   anvil                                    # Start local chain
 *   forge script script/DeployPermit2Local.s.sol --broadcast --rpc-url http://localhost:8545
 *
 * Or deploy to Sepolia:
 *   forge script script/DeployPermit2Local.s.sol --broadcast --rpc-url <sepolia_rpc> --account <name>
 */
contract DeployPermit2Local is Script {
    function run() external {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(deployerPrivateKey);

        // 1. Deploy Permit2 (Uniswap's canonical implementation)
        Permit2 permit2 = new Permit2();
        console.log("Permit2 deployed to:", address(permit2));

        // 2. Deploy MyToken with 1,000,000 initial supply
        MyToken token = new MyToken(1_000_000);
        console.log("MyToken deployed to:", address(token));

        // 3. Deploy TokenBankPermit2
        TokenBankPermit2 bank = new TokenBankPermit2(address(token), address(permit2));
        console.log("TokenBankPermit2 deployed to:", address(bank));

        // 4. Mint some tokens to the deployer for testing
        // (MyToken already mints to deployer in constructor)

        vm.stopBroadcast();

        console.log("\n=== Deployment Summary ===");
        console.log("Permit2:", address(permit2));
        console.log("MyToken:", address(token));
        console.log("TokenBankPermit2:", address(bank));
        console.log("\nAdd these to your frontend .env:");
        console.log("VITE_PERMIT2_ADDRESS=", address(permit2));
        console.log("VITE_TOKEN_ADDRESS=", address(token));
        console.log("VITE_TOKEN_BANK_ADDRESS=", address(bank));
    }
}
