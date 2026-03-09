#!/usr/bin/env python3

import requests
import json
import sys
from datetime import datetime

class BiomarkerAPITester:
    def __init__(self, base_url="https://helix.example.com"):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.failed_tests = []
        self.critical_bugs = []
        self.flaky_endpoints = []

    def log_test(self, name, success, details="", expected_vs_actual=""):
        """Log test results"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name} - PASSED")
            if details:
                print(f"   Details: {details}")
        else:
            self.failed_tests.append({
                "test": name,
                "details": details,
                "expected_vs_actual": expected_vs_actual
            })
            print(f"❌ {name} - FAILED")
            if details:
                print(f"   Details: {details}")
            if expected_vs_actual:
                print(f"   Expected vs Actual: {expected_vs_actual}")

    def test_api_endpoint(self, endpoint, method="GET", expected_status=200, data=None, expected_fields=None, min_count=None, timeout=60):
        """Generic API endpoint tester"""
        url = f"{self.base_url}/api/{endpoint}"
        headers = {'Content-Type': 'application/json'}
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, timeout=timeout)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, timeout=timeout)

            # Check status code
            if response.status_code != expected_status:
                self.log_test(
                    f"{method} /{endpoint}",
                    False,
                    f"Status code {response.status_code}, expected {expected_status}",
                    f"Expected: {expected_status}, Got: {response.status_code}"
                )
                if response.status_code >= 500:
                    self.critical_bugs.append({
                        "endpoint": f"/api/{endpoint}",
                        "issue": f"Returns {response.status_code} server error",
                        "impact": "API completely broken",
                        "fix_priority": "CRITICAL"
                    })
                return False, None

            try:
                response_data = response.json()
            except json.JSONDecodeError:
                self.log_test(
                    f"{method} /{endpoint}",
                    False,
                    "Invalid JSON response",
                    f"Expected valid JSON, got: {response.text[:200]}"
                )
                return False, None

            # Check expected fields exist
            if expected_fields:
                missing_fields = []
                for field in expected_fields:
                    if field not in response_data:
                        missing_fields.append(field)
                
                if missing_fields:
                    self.log_test(
                        f"{method} /{endpoint} - fields check",
                        False,
                        f"Missing required fields: {missing_fields}",
                        f"Expected fields: {expected_fields}, Missing: {missing_fields}"
                    )
                    return False, response_data

            # Check minimum count if specified
            if min_count is not None:
                if isinstance(response_data, dict) and 'results' in response_data:
                    actual_count = len(response_data['results'])
                elif isinstance(response_data, dict) and 'nodes' in response_data:
                    actual_count = len(response_data['nodes'])
                elif isinstance(response_data, list):
                    actual_count = len(response_data)
                else:
                    actual_count = 0

                if actual_count < min_count:
                    self.log_test(
                        f"{method} /{endpoint} - count check",
                        False,
                        f"Expected at least {min_count} items, got {actual_count}",
                        f"Expected: >={min_count}, Got: {actual_count}"
                    )
                    return False, response_data

            self.log_test(f"{method} /{endpoint}", True, f"Status: {response.status_code}")
            return True, response_data

        except requests.exceptions.Timeout:
            self.log_test(
                f"{method} /{endpoint}",
                False,
                f"Request timeout (>{timeout}s)",
                f"Expected: response within {timeout}s, Got: timeout"
            )
            self.flaky_endpoints.append({
                "endpoint": f"/api/{endpoint}",
                "failure_rate": "100% timeout",
                "symptoms": f"Request timeout after {timeout} seconds",
                "workaround": "Increase timeout or check server performance"
            })
            return False, None
        except requests.exceptions.RequestException as e:
            self.log_test(
                f"{method} /{endpoint}",
                False,
                f"Request error: {str(e)}",
                f"Expected: successful request, Got: {type(e).__name__}"
            )
            return False, None

    def test_dashboard_stats(self):
        """Test dashboard stats endpoint"""
        print("\n🔍 Testing Dashboard Stats...")
        success, data = self.test_api_endpoint(
            "dashboard/stats",
            expected_fields=["trials_analyzed", "biomarkers_tracked", "graph_nodes", "recent_trials"]
        )
        
        if success and data:
            # Verify specific expected values
            expected_trials = 1
            expected_biomarkers = 9 
            expected_nodes = 24
            
            trials = data.get("trials_analyzed", 0)
            biomarkers = data.get("biomarkers_tracked", 0) 
            nodes = data.get("graph_nodes", 0)
            
            if trials == expected_trials:
                self.log_test("Dashboard - trials count", True, f"Trials: {trials}")
            else:
                self.log_test("Dashboard - trials count", False, 
                             f"Expected {expected_trials} trials, got {trials}")
            
            if biomarkers == expected_biomarkers:
                self.log_test("Dashboard - biomarkers count", True, f"Biomarkers: {biomarkers}")
            else:
                self.log_test("Dashboard - biomarkers count", False,
                             f"Expected {expected_biomarkers} biomarkers, got {biomarkers}")
                
            if nodes == expected_nodes:
                self.log_test("Dashboard - graph nodes", True, f"Nodes: {nodes}")
            else:
                self.log_test("Dashboard - graph nodes", False,
                             f"Expected {expected_nodes} nodes, got {nodes}")
        
        return success

    def test_data_sources(self):
        """Test data sources endpoint"""
        print("\n🔍 Testing Data Sources...")
        success, data = self.test_api_endpoint(
            "data-sources",
            expected_fields=["sources"]
        )
        
        if success and data:
            sources = data.get("sources", [])
            active_sources = [s for s in sources if s.get("status") == "active"]
            planned_sources = [s for s in sources if s.get("status") == "planned"]
            
            expected_total = 6
            expected_active = 2
            expected_planned = 4
            
            if len(sources) == expected_total:
                self.log_test("Data sources - total count", True, f"Total sources: {len(sources)}")
            else:
                self.log_test("Data sources - total count", False,
                             f"Expected {expected_total} sources, got {len(sources)}")
                
            if len(active_sources) == expected_active:
                self.log_test("Data sources - active count", True, f"Active: {len(active_sources)}")
            else:
                self.log_test("Data sources - active count", False,
                             f"Expected {expected_active} active, got {len(active_sources)}")
                
            if len(planned_sources) == expected_planned:
                self.log_test("Data sources - planned count", True, f"Planned: {len(planned_sources)}")
            else:
                self.log_test("Data sources - planned count", False,
                             f"Expected {expected_planned} planned, got {len(planned_sources)}")
        
        return success

    def test_demo_trial(self):
        """Test demo trial NCT04165317"""
        print("\n🔍 Testing Demo Trial NCT04165317...")
        success, data = self.test_api_endpoint(
            "trials/NCT04165317",
            expected_fields=["nct_id", "title", "experimental", "comparator", "indication", 
                           "stage", "indication_type", "line_of_therapy", "population", 
                           "prior_exposure", "biomarker", "primary_outcome", "secondary_outcome"]
        )
        
        if success and data:
            nct_id = data.get("nct_id")
            if nct_id == "NCT04165317":
                self.log_test("Demo trial - NCT ID", True, f"NCT ID: {nct_id}")
            else:
                self.log_test("Demo trial - NCT ID", False, f"Expected NCT04165317, got {nct_id}")
            
            # Check all extraction fields have data
            extraction_fields = ["experimental", "comparator", "indication", "stage", 
                               "indication_type", "line_of_therapy", "population", 
                               "prior_exposure", "biomarker", "primary_outcome", "secondary_outcome"]
            
            populated_fields = 0
            for field in extraction_fields:
                if data.get(field) and data.get(field).strip():
                    populated_fields += 1
            
            if populated_fields >= 8:  # At least 8 of 11 fields should be populated
                self.log_test("Demo trial - extraction fields", True, 
                             f"{populated_fields}/{len(extraction_fields)} fields populated")
            else:
                self.log_test("Demo trial - extraction fields", False,
                             f"Only {populated_fields}/{len(extraction_fields)} fields populated")
        
        return success

    def test_trials_search(self):
        """Test clinical trials search"""
        print("\n🔍 Testing Clinical Trials Search...")
        success, data = self.test_api_endpoint(
            "trials/search?query=PD-L1 bladder cancer",
            expected_fields=["results", "total"],
            min_count=1
        )
        
        if success and data:
            results = data.get("results", [])
            total = data.get("total", 0)
            
            if len(results) > 0:
                self.log_test("Trials search - results", True, f"Found {len(results)} results")
                
                # Check first result structure
                first_result = results[0]
                required_fields = ["nct_id", "title", "status", "conditions", "interventions"]
                missing_fields = [f for f in required_fields if f not in first_result]
                
                if not missing_fields:
                    self.log_test("Trials search - result structure", True, "All required fields present")
                else:
                    self.log_test("Trials search - result structure", False,
                                 f"Missing fields: {missing_fields}")
            else:
                self.log_test("Trials search - results", False, "No results returned")
        
        return success

    def test_pubmed_search(self):
        """Test PubMed search"""
        print("\n🔍 Testing PubMed Search...")
        success, data = self.test_api_endpoint(
            "pubmed/search?query=PD-L1 biomarker",
            expected_fields=["results", "total"],
            min_count=1
        )
        
        if success and data:
            results = data.get("results", [])
            total = data.get("total", 0)
            
            if len(results) > 0:
                self.log_test("PubMed search - results", True, f"Found {len(results)} results")
                
                # Check first result structure
                first_result = results[0]
                required_fields = ["pmid", "title", "authors", "journal"]
                missing_fields = [f for f in required_fields if f not in first_result]
                
                if not missing_fields:
                    self.log_test("PubMed search - result structure", True, "All required fields present")
                else:
                    self.log_test("PubMed search - result structure", False,
                                 f"Missing fields: {missing_fields}")
            else:
                self.log_test("PubMed search - results", False, "No results returned")
        
        return success

    def test_knowledge_graph(self):
        """Test knowledge graph endpoint"""
        print("\n🔍 Testing Knowledge Graph...")
        success, data = self.test_api_endpoint(
            "knowledge-graph",
            expected_fields=["nodes", "edges"]
        )
        
        if success and data:
            nodes = data.get("nodes", [])
            edges = data.get("edges", [])
            
            expected_nodes = 24
            expected_edges = 28
            
            if len(nodes) == expected_nodes:
                self.log_test("Knowledge graph - nodes count", True, f"Nodes: {len(nodes)}")
            else:
                self.log_test("Knowledge graph - nodes count", False,
                             f"Expected {expected_nodes} nodes, got {len(nodes)}")
                
            if len(edges) == expected_edges:
                self.log_test("Knowledge graph - edges count", True, f"Edges: {len(edges)}")
            else:
                self.log_test("Knowledge graph - edges count", False,
                             f"Expected {expected_edges} edges, got {len(edges)}")
        
        return success

    def test_ai_agent_chat(self):
        """Test AI agent chat"""
        print("\n🔍 Testing AI Agent Chat...")
        test_message = {
            "message": "What are biomarkers in precision medicine?",
            "context": ""
        }
        
        success, data = self.test_api_endpoint(
            "agent/chat",
            method="POST",
            data=test_message,
            expected_fields=["response"]
        )
        
        if success and data:
            response = data.get("response", "")
            if len(response) > 50:  # Should get a substantial response
                self.log_test("AI agent - response quality", True, f"Response length: {len(response)} chars")
            else:
                self.log_test("AI agent - response quality", False,
                             f"Response too short: {len(response)} chars")
        
        return success

    def test_transformers_status(self):
        """Test BERT transformers status endpoint"""
        print("\n🔍 Testing Transformers Status...")
        success, data = self.test_api_endpoint(
            "transformers/status",
            expected_fields=["pubmed_bert", "bioclinical_bert"]
        )
        
        if success and data:
            pubmed_bert = data.get("pubmed_bert", {})
            bioclinical_bert = data.get("bioclinical_bert", {})
            
            # Check PubMed BERT structure
            if "model_id" in pubmed_bert and "loaded" in pubmed_bert and "status" in pubmed_bert:
                self.log_test("Transformers status - PubMed BERT structure", True, 
                             f"Model: {pubmed_bert.get('model_id', 'N/A')}")
                
                # Check model ID
                expected_model = "microsoft/BiomedNLP-PubMedBERT-base-uncased-abstract-fulltext"
                if pubmed_bert.get("model_id") == expected_model:
                    self.log_test("Transformers - PubMed BERT model ID", True, f"Correct model: {expected_model}")
                else:
                    self.log_test("Transformers - PubMed BERT model ID", False,
                                 f"Expected {expected_model}, got {pubmed_bert.get('model_id')}")
            else:
                self.log_test("Transformers status - PubMed BERT structure", False,
                             "Missing required fields in PubMed BERT data")
            
            # Check BioClinical BERT structure
            if "model_id" in bioclinical_bert and "loaded" in bioclinical_bert and "status" in bioclinical_bert:
                self.log_test("Transformers status - BioClinical BERT structure", True,
                             f"Model: {bioclinical_bert.get('model_id', 'N/A')}")
                
                # Check model ID
                expected_model = "emilyalsentzer/Bio_ClinicalBERT"
                if bioclinical_bert.get("model_id") == expected_model:
                    self.log_test("Transformers - BioClinical BERT model ID", True, f"Correct model: {expected_model}")
                else:
                    self.log_test("Transformers - BioClinical BERT model ID", False,
                                 f"Expected {expected_model}, got {bioclinical_bert.get('model_id')}")
            else:
                self.log_test("Transformers status - BioClinical BERT structure", False,
                             "Missing required fields in BioClinical BERT data")
        
        return success

    def test_pubmed_bert_processing(self):
        """Test PubMed BERT processing endpoint"""
        print("\n🔍 Testing PubMed BERT Processing...")
        
        # First, get a PMID from PubMed search
        print("  Getting PMID from PubMed search...")
        search_success, search_data = self.test_api_endpoint(
            "pubmed/search?query=biomarker&max_results=5",
            expected_fields=["results"]
        )
        
        if not search_success or not search_data.get("results"):
            self.log_test("PubMed BERT - get PMID", False, "Cannot get PMID from PubMed search")
            return False
        
        pmid = search_data["results"][0]["pmid"]
        self.log_test("PubMed BERT - get PMID", True, f"Using PMID: {pmid}")
        
        # Test BERT processing with longer timeout
        print(f"  Processing PMID {pmid} with PubMed BERT (may take ~10 seconds on first call)...")
        success, data = self.test_api_endpoint(
            f"pubmed/{pmid}/process",
            method="POST",
            expected_fields=["model", "model_id", "relevance_score", "primary_category", 
                           "classification_scores", "entities", "entity_summary"]
        )
        
        if success and data:
            # Validate model info
            if data.get("model") == "PubMed BERT":
                self.log_test("PubMed BERT - model name", True, "Model: PubMed BERT")
            else:
                self.log_test("PubMed BERT - model name", False,
                             f"Expected 'PubMed BERT', got '{data.get('model')}'")
            
            # Check relevance score
            relevance = data.get("relevance_score", 0)
            if 0 <= relevance <= 1:
                self.log_test("PubMed BERT - relevance score", True, f"Score: {relevance}")
            else:
                self.log_test("PubMed BERT - relevance score", False,
                             f"Score should be 0-1, got {relevance}")
            
            # Check entities
            entities = data.get("entities", [])
            entity_summary = data.get("entity_summary", {})
            
            if len(entities) > 0:
                self.log_test("PubMed BERT - entities extraction", True, f"Found {len(entities)} entities")
            else:
                self.log_test("PubMed BERT - entities extraction", False, "No entities found")
            
            # Check entity summary structure
            expected_categories = ["biomarkers", "drugs", "diseases", "endpoints", "technologies"]
            missing_cats = [cat for cat in expected_categories if cat not in entity_summary]
            
            if not missing_cats:
                self.log_test("PubMed BERT - entity summary categories", True, "All categories present")
            else:
                self.log_test("PubMed BERT - entity summary categories", False,
                             f"Missing categories: {missing_cats}")
        
        return success

    def test_bioclinical_bert_processing(self):
        """Test BioClinical BERT processing endpoint"""
        print("\n🔍 Testing BioClinical BERT Processing...")
        
        # Use demo trial NCT04165317
        nct_id = "NCT04165317"
        print(f"  Processing trial {nct_id} with BioClinical BERT (may take ~10 seconds on first call)...")
        
        success, data = self.test_api_endpoint(
            f"trials/{nct_id}/process-bert",
            method="POST",
            expected_fields=["model", "model_id", "entities", "entity_summary", 
                           "biomarker_drug_relationships", "detected_line_of_therapy", "trial_classification"]
        )
        
        if success and data:
            # Validate model info
            if data.get("model") == "BioClinical BERT":
                self.log_test("BioClinical BERT - model name", True, "Model: BioClinical BERT")
            else:
                self.log_test("BioClinical BERT - model name", False,
                             f"Expected 'BioClinical BERT', got '{data.get('model')}'")
            
            # Check entities
            entities = data.get("entities", [])
            entity_summary = data.get("entity_summary", {})
            
            if len(entities) > 0:
                self.log_test("BioClinical BERT - entities extraction", True, f"Found {len(entities)} entities")
            else:
                self.log_test("BioClinical BERT - entities extraction", False, "No entities found")
            
            # Check biomarker-drug relationships
            relationships = data.get("biomarker_drug_relationships", [])
            if len(relationships) > 0:
                self.log_test("BioClinical BERT - biomarker-drug pairs", True, f"Found {len(relationships)} relationships")
                
                # Validate relationship structure
                first_rel = relationships[0]
                if "biomarker" in first_rel and "drug" in first_rel and "relationship_score" in first_rel:
                    self.log_test("BioClinical BERT - relationship structure", True,
                                 f"Example: {first_rel['biomarker']} - {first_rel['drug']} (score: {first_rel['relationship_score']})")
                else:
                    self.log_test("BioClinical BERT - relationship structure", False,
                                 "Missing required fields in relationships")
            else:
                self.log_test("BioClinical BERT - biomarker-drug pairs", False, "No relationships found")
            
            # Check line of therapy detection
            line_of_therapy = data.get("detected_line_of_therapy", [])
            if len(line_of_therapy) > 0:
                self.log_test("BioClinical BERT - line of therapy", True, f"Detected: {', '.join(line_of_therapy)}")
            else:
                self.log_test("BioClinical BERT - line of therapy", False, "No line of therapy detected")
            
            # Check trial classification
            trial_class = data.get("trial_classification", {})
            if "is_biomarker_driven" in trial_class and "therapeutic_area" in trial_class:
                self.log_test("BioClinical BERT - trial classification", True,
                             f"Biomarker-driven: {trial_class.get('is_biomarker_driven')}")
            else:
                self.log_test("BioClinical BERT - trial classification", False,
                             "Missing trial classification fields")
        
        return success

    def run_all_tests(self):
        """Run comprehensive API testing"""
        print("🚀 Starting Biomarker Intelligence Framework API Testing")
        print(f"📡 Backend URL: {self.base_url}")
        print(f"⏰ Test started: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        print("=" * 80)

        # Run all tests
        test_results = []
        
        test_results.append(self.test_dashboard_stats())
        test_results.append(self.test_data_sources()) 
        test_results.append(self.test_demo_trial())
        test_results.append(self.test_trials_search())
        test_results.append(self.test_pubmed_search())
        test_results.append(self.test_knowledge_graph())
        test_results.append(self.test_ai_agent_chat())
        
        # New BERT-specific tests
        test_results.append(self.test_transformers_status())
        test_results.append(self.test_pubmed_bert_processing())
        test_results.append(self.test_bioclinical_bert_processing())

        # Print summary
        print("\n" + "=" * 80)
        print("📊 TEST SUMMARY")
        print("=" * 80)
        print(f"✅ Tests Passed: {self.tests_passed}")
        print(f"❌ Tests Failed: {len(self.failed_tests)}")
        print(f"📈 Success Rate: {self.tests_passed}/{self.tests_run} ({(self.tests_passed/self.tests_run)*100:.1f}%)")
        
        if self.failed_tests:
            print(f"\n❌ FAILED TESTS:")
            for i, test in enumerate(self.failed_tests, 1):
                print(f"  {i}. {test['test']}")
                if test['details']:
                    print(f"     Details: {test['details']}")
        
        if self.critical_bugs:
            print(f"\n🚨 CRITICAL BUGS:")
            for bug in self.critical_bugs:
                print(f"  - {bug['endpoint']}: {bug['issue']}")
        
        print(f"\n⏰ Test completed: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
        
        # Return 0 if all tests passed, 1 if any failed
        return 0 if self.tests_passed == self.tests_run else 1

def main():
    tester = BiomarkerAPITester()
    return tester.run_all_tests()

if __name__ == "__main__":
    sys.exit(main())