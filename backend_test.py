#!/usr/bin/env python3
"""
Backend API Testing for AI-Powered Production Failure Analyser
Tests all REST endpoints, WebSocket connection, and failure scenarios
"""

import asyncio
import json
import sys
import time
import websockets
from datetime import datetime
import requests
from typing import Dict, Any, List

# Use the public endpoint from frontend .env
BACKEND_URL = "https://issue-radar-3.preview.emergentagent.com"

class ProductionAnalyserTester:
    def __init__(self, base_url: str = BACKEND_URL):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.websocket_messages = []
        
    def log_test(self, name: str, success: bool, details: str = ""):
        """Log test results"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name} - PASSED {details}")
        else:
            print(f"❌ {name} - FAILED {details}")
        return success

    def test_health_endpoint(self) -> bool:
        """Test the health check endpoint"""
        try:
            response = requests.get(f"{self.base_url}/api/health", timeout=10)
            success = response.status_code == 200
            data = response.json() if success else {}
            return self.log_test(
                "Health Check", 
                success, 
                f"Status: {response.status_code}, Data: {data}"
            )
        except Exception as e:
            return self.log_test("Health Check", False, f"Error: {str(e)}")

    def test_inject_scenario(self, scenario: str) -> bool:
        """Test scenario injection endpoint"""
        try:
            response = requests.post(
                f"{self.base_url}/api/inject",
                json={"scenario": scenario},
                headers={"Content-Type": "application/json"},
                timeout=10
            )
            success = response.status_code == 200
            data = response.json() if success else {}
            return self.log_test(
                f"Inject Scenario ({scenario})", 
                success, 
                f"Status: {response.status_code}, Data: {data}"
            )
        except Exception as e:
            return self.log_test(f"Inject Scenario ({scenario})", False, f"Error: {str(e)}")

    def test_invalid_scenario(self) -> bool:
        """Test invalid scenario injection"""
        try:
            response = requests.post(
                f"{self.base_url}/api/inject",
                json={"scenario": "invalid_scenario"},
                headers={"Content-Type": "application/json"},
                timeout=10
            )
            success = response.status_code == 400
            return self.log_test(
                "Invalid Scenario Rejection", 
                success, 
                f"Status: {response.status_code} (expected 400)"
            )
        except Exception as e:
            return self.log_test("Invalid Scenario Rejection", False, f"Error: {str(e)}")

    def test_manual_analysis(self) -> bool:
        """Test manual analysis endpoint"""
        try:
            response = requests.post(
                f"{self.base_url}/api/analyse",
                headers={"Content-Type": "application/json"},
                timeout=30  # AI analysis might take longer
            )
            success = response.status_code == 200
            data = response.json() if success else {}
            
            # Check if response has expected AI analysis structure
            if success and data:
                expected_fields = ['severity', 'rootCause', 'evidence', 'immediateActions', 'affectedComponents', 'estimatedImpact']
                has_fields = all(field in data for field in expected_fields)
                return self.log_test(
                    "Manual Analysis", 
                    has_fields, 
                    f"Status: {response.status_code}, Fields: {list(data.keys())}"
                )
            else:
                return self.log_test(
                    "Manual Analysis", 
                    success, 
                    f"Status: {response.status_code}, Data: {data}"
                )
        except Exception as e:
            return self.log_test("Manual Analysis", False, f"Error: {str(e)}")

    async def test_websocket_connection(self) -> bool:
        """Test WebSocket connection and message reception"""
        try:
            ws_url = self.base_url.replace('https://', 'wss://').replace('http://', 'ws://') + '/api/ws'
            print(f"🔌 Connecting to WebSocket: {ws_url}")
            
            async with websockets.connect(ws_url) as websocket:
                print("🔌 WebSocket connected successfully")
                
                # Wait for initial messages
                messages_received = 0
                start_time = time.time()
                
                while messages_received < 5 and (time.time() - start_time) < 15:
                    try:
                        message = await asyncio.wait_for(websocket.recv(), timeout=3.0)
                        data = json.loads(message)
                        self.websocket_messages.append(data)
                        messages_received += 1
                        print(f"📨 Received message {messages_received}: {data.get('type', 'unknown')}")
                    except asyncio.TimeoutError:
                        print("⏰ Timeout waiting for message")
                        break
                
                success = messages_received >= 2  # Should receive at least scenario_changed and metrics
                return self.log_test(
                    "WebSocket Connection", 
                    success, 
                    f"Received {messages_received} messages in {time.time() - start_time:.1f}s"
                )
                
        except Exception as e:
            return self.log_test("WebSocket Connection", False, f"Error: {str(e)}")

    def analyze_websocket_messages(self) -> Dict[str, bool]:
        """Analyze received WebSocket messages for expected types"""
        results = {}
        message_types = [msg.get('type') for msg in self.websocket_messages]
        
        # Check for expected message types
        expected_types = ['scenario_changed', 'metrics', 'log']
        for msg_type in expected_types:
            found = msg_type in message_types
            results[f"WebSocket {msg_type} messages"] = found
            self.log_test(f"WebSocket {msg_type} messages", found, f"Found: {found}")
        
        # Check metrics data structure
        metrics_msgs = [msg for msg in self.websocket_messages if msg.get('type') == 'metrics']
        if metrics_msgs:
            metrics_data = metrics_msgs[0].get('data', {})
            expected_metrics = ['cpuUsage', 'memoryUsage', 'requestsPerSecond', 'errorRate', 'diskUsage', 'dbResponseTime', 'activeConnections']
            has_all_metrics = all(metric in metrics_data for metric in expected_metrics)
            results["Metrics data structure"] = has_all_metrics
            self.log_test("Metrics data structure", has_all_metrics, f"Metrics: {list(metrics_data.keys())}")
        
        return results

    def test_all_scenarios(self) -> Dict[str, bool]:
        """Test all failure scenarios"""
        scenarios = ['memory_leak', 'db_timeout', 'api_failure', 'disk_full', 'deployment_regression', 'none']
        results = {}
        
        for scenario in scenarios:
            success = self.test_inject_scenario(scenario)
            results[f"Scenario: {scenario}"] = success
            time.sleep(1)  # Brief pause between scenarios
        
        return results

    async def run_all_tests(self) -> Dict[str, Any]:
        """Run comprehensive test suite"""
        print("🚀 Starting AI-Powered Production Failure Analyser Backend Tests")
        print(f"🎯 Testing endpoint: {self.base_url}")
        print("=" * 80)
        
        results = {}
        
        # Basic API tests
        print("\n📡 Testing REST API Endpoints...")
        results["health_check"] = self.test_health_endpoint()
        results["invalid_scenario"] = self.test_invalid_scenario()
        results["manual_analysis"] = self.test_manual_analysis()
        
        # Scenario injection tests
        print("\n🎭 Testing Failure Scenarios...")
        scenario_results = self.test_all_scenarios()
        results.update(scenario_results)
        
        # WebSocket tests
        print("\n🔌 Testing WebSocket Connection...")
        results["websocket_connection"] = await self.test_websocket_connection()
        
        # Analyze WebSocket messages
        print("\n📊 Analyzing WebSocket Messages...")
        ws_analysis = self.analyze_websocket_messages()
        results.update(ws_analysis)
        
        # Summary
        print("\n" + "=" * 80)
        print(f"📊 Test Summary: {self.tests_passed}/{self.tests_run} tests passed")
        print(f"✅ Success Rate: {(self.tests_passed/self.tests_run)*100:.1f}%")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed! Backend is working correctly.")
        else:
            print("⚠️  Some tests failed. Check the details above.")
        
        return {
            "total_tests": self.tests_run,
            "passed_tests": self.tests_passed,
            "success_rate": (self.tests_passed/self.tests_run)*100,
            "detailed_results": results,
            "websocket_messages_count": len(self.websocket_messages)
        }

async def main():
    """Main test execution"""
    tester = ProductionAnalyserTester()
    results = await tester.run_all_tests()
    
    # Return appropriate exit code
    return 0 if results["passed_tests"] == results["total_tests"] else 1

if __name__ == "__main__":
    try:
        exit_code = asyncio.run(main())
        sys.exit(exit_code)
    except KeyboardInterrupt:
        print("\n🛑 Tests interrupted by user")
        sys.exit(1)
    except Exception as e:
        print(f"\n💥 Test execution failed: {str(e)}")
        sys.exit(1)